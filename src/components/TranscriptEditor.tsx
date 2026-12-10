import { Merge, Scissors, Trash2 } from 'lucide-react'
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { isCut, lineCut, type Cut } from '../lib/cuts'
import { formatClock } from '../lib/export'
import { wordOffsets } from '../lib/find'
import { UNSURE, wordCore } from '../lib/confidence'
import { newId } from '../lib/segments'
import type { Issue } from '../lib/rules'
import { speakerColor, turnStart } from '../lib/speakers'
import type { Segment, Speaker } from '../lib/types'

export interface EditorActions {
  onSeek: (seconds: number) => void
  onEdit: (id: string, text: string) => void
  /** Commit `text` to the line, then split it at `offset` (in normalised text). */
  onSplit: (id: string, text: string, offset: number, rightId: string) => void
  /** Commit `text` to the line, then join it onto the line before it. */
  onMergePrev: (id: string, text: string) => void
  /** Commit `text` to the line, then join the next line onto it. */
  onMergeNext: (id: string, text: string) => void
  onDelete: (id: string) => void
  onUndo: () => void
  /** Give a line to a speaker; 'new' adds a speaker. */
  onSpeaker: (id: string, speaker: string) => void
  /**
   * Commit `text`, then cut the words overlapping characters [from, to) from the
   * video (the whole line without a range), or put them back if already cut.
   */
  onCut: (id: string, text: string, from?: number, to?: number) => void
}

interface Props {
  actions: EditorActions
  segments: Segment[]
  activeId: string | null
  follow: boolean
  issues: Map<string, Issue[]>
  speakers?: Speaker[]
  /** Lines are streaming in: animate new rows as they arrive. */
  live?: boolean
  /** Parts of the recording left out of the edited version. */
  cuts?: Cut[]
  /** Underline the words Whisper was unsure of. */
  unsure?: boolean
  /** Select this word and bring it into view (stepping through unsure words). */
  pick?: { id: string; index: number; n: number } | null
}

const NO_CUTS: Cut[] = []

// Cut words are struck through with the CSS Custom Highlight API, like the
// karaoke word, so the editable text stays plain.
const highlights = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights
const HighlightCtor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight

type Focus = { id: string; offset: number }

export function TranscriptEditor({ segments, activeId, follow, actions, issues, speakers, live, cuts = NO_CUTS, unsure = false, pick = null }: Props) {
  const listRef = useRef<HTMLOListElement>(null)

  // Strike through the cut words of partly cut lines (whole lines are styled by class).
  useEffect(() => {
    if (!highlights || !HighlightCtor) return
    if (!cuts.length) return void highlights.delete('cut')
    const ranges: Range[] = []
    for (const s of segments) {
      if (!s.words?.length || lineCut(cuts, s) !== 'some') continue
      const node = listRef.current?.querySelector(`[data-id="${s.id}"] .text`)?.firstChild
      if (node?.nodeType !== Node.TEXT_NODE || node.textContent !== s.text) continue
      for (const o of wordOffsets(s.text, s.words)) {
        if (!isCut(cuts, o.word.start, o.word.end)) continue
        const r = document.createRange()
        r.setStart(node, o.from)
        r.setEnd(node, o.to)
        ranges.push(r)
      }
    }
    highlights.set('cut', new HighlightCtor(...ranges))
    return () => void highlights.delete('cut')
  }, [segments, cuts])

  /** The text node of a line, if it still shows the line's text. */
  const textNode = useCallback((s: Segment) => {
    const node = listRef.current?.querySelector(`[data-id="${s.id}"] .text`)?.firstChild
    return node?.nodeType === Node.TEXT_NODE && node.textContent === s.text ? node : null
  }, [])

  // Underline the words Whisper was unsure of, leaving out cut ones.
  useEffect(() => {
    if (!highlights || !HighlightCtor) return
    if (!unsure) return void highlights.delete('unsure')
    const ranges: Range[] = []
    for (const s of segments) {
      if (!s.words?.some((w) => w.confidence !== undefined && w.confidence < UNSURE)) continue
      const node = textNode(s)
      if (!node) continue
      for (const o of wordOffsets(s.text, s.words)) {
        if (o.word.confidence === undefined || o.word.confidence >= UNSURE || isCut(cuts, o.word.start, o.word.end)) continue
        const core = wordCore(s.text, o.from, o.to)
        const r = document.createRange()
        r.setStart(node, core.from)
        r.setEnd(node, core.to)
        ranges.push(r)
      }
    }
    highlights.set('unsure', new HighlightCtor(...ranges))
    return () => void highlights.delete('unsure')
  }, [segments, cuts, unsure, textNode])

  // Select the picked word, so typing replaces it.
  useEffect(() => {
    if (!pick) return
    const s = segments.find((x) => x.id === pick.id)
    const node = s && textNode(s)
    const o = s?.words && wordOffsets(s.text, s.words).find((x) => x.word === s.words![pick.index])
    if (!node || !o) return
    const el = node.parentElement as HTMLElement
    el.focus({ preventScroll: true })
    const core = wordCore(s.text, o.from, o.to)
    const r = document.createRange()
    r.setStart(node, core.from)
    r.setEnd(node, core.to)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(r)
    el.closest('.seg')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Only when picked, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick])
  const pendingFocus = useRef<Focus | null>(null)
  const setFocus = useCallback((f: Focus) => void (pendingFocus.current = f), [])

  useEffect(() => {
    if (!follow || !activeId || !listRef.current) return
    // Don't yank the view away while someone is typing.
    const a = document.activeElement as HTMLElement | null
    if (a?.isContentEditable && listRef.current.contains(a)) return
    listRef.current.querySelector(`[data-id="${activeId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeId, follow])

  // Put the caret where a split or merge left off, once the new rows exist.
  useLayoutEffect(() => {
    const f = pendingFocus.current
    if (!f) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-id="${f.id}"] .text`)
    if (!el) return
    pendingFocus.current = null
    setCaret(el, f.offset)
  }, [segments])

  return (
    <ol className={`transcript${live ? ' live' : ''}`} ref={listRef}>
      {segments.map((s, i) => (
        <Row
          key={s.id}
          segment={s}
          prev={segments[i - 1]}
          isLast={i === segments.length - 1}
          active={s.id === activeId}
          issue={issues.get(s.id)?.map((x) => x.message).join('\n')}
          actions={actions}
          setFocus={setFocus}
          speakers={speakers}
          cut={cuts.length ? lineCut(cuts, s) : 'none'}
        />
      ))}
    </ol>
  )
}

const Row = memo(function Row({
  segment,
  prev,
  isLast,
  active,
  issue,
  actions,
  setFocus,
  speakers,
  cut,
}: {
  segment: Segment
  prev?: Segment
  isLast: boolean
  active: boolean
  /** Rule problems, one per line of text. */
  issue?: string
  actions: EditorActions
  setFocus: (f: Focus) => void
  speakers?: Speaker[]
  cut: 'none' | 'some' | 'all'
}) {
  const id = segment.id
  const hasSpeakers = !!speakers?.length
  const turn = hasSpeakers && turnStart(segment, prev)
  const color = speakerColor(speakers, segment.speaker)
  const picker = (cls: string) => (
    <select
      className={cls}
      value={segment.speaker ?? ''}
      style={color ? { color } : undefined}
      onChange={(e) => actions.onSpeaker(id, e.target.value)}
      aria-label="Speaker of this line"
      title="Speaker of this line"
    >
      {!segment.speaker && <option value="">Unknown</option>}
      {speakers!.map((sp) => (
        <option key={sp.id} value={sp.id}>
          {sp.name}
        </option>
      ))}
      <option value="new">+ New speaker</option>
    </select>
  )
  return (
    <li
      className={`seg${active ? ' active' : ''}${issue ? ' has-issue' : ''}${turn ? ' turn' : ''}${cut === 'all' ? ' cut' : ''}`}
      data-id={id}
      style={color ? ({ '--spk': color } as React.CSSProperties) : undefined}
    >
      <button className="ts" onClick={() => actions.onSeek(segment.start)} title={`Play from here (${formatClock(segment.start)}–${formatClock(segment.end)})`}>
        {formatClock(segment.start)}
      </button>
      {issue && (
        <span className="issue" title={issue} aria-label={issue}>
          !
        </span>
      )}
      <div className="seg-body">
      {turn && picker('spk')}
      <div
        // Remount when the text changes from outside (undo, split, merge) so
        // the DOM never holds stale edits.
        key={segment.text}
        className="text"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck
        onBlur={(e) => {
          const text = e.currentTarget.textContent ?? ''
          if (text !== segment.text) actions.onEdit(id, text)
        }}
        onKeyDown={(e) => {
          const el = e.currentTarget
          const text = el.textContent ?? ''
          const sel = window.getSelection()
          const collapsed = !!sel && sel.isCollapsed
          const caret = getCaret(el)
          const mod = e.metaKey || e.ctrlKey

          if (e.key === 'Escape') {
            e.preventDefault()
            el.textContent = segment.text
            el.blur()
          } else if (e.key === 'Enter') {
            e.preventDefault()
            const offset = normOffset(text, caret)
            if (collapsed && offset > 0 && offset < normText(text).length) {
              const rightId = newId()
              actions.onSplit(id, text, offset, rightId)
              setFocus({ id: rightId, offset: 0 })
            } else el.blur()
          } else if (e.key === 'Backspace' && collapsed && caret === 0 && prev) {
            e.preventDefault()
            actions.onMergePrev(id, text)
            setFocus({ id: prev.id, offset: prev.text.length + (normText(text) ? 1 : 0) })
          } else if (e.key === 'Delete' && collapsed && caret === text.length && !isLast) {
            e.preventDefault()
            actions.onMergeNext(id, text)
            setFocus({ id, offset: normText(text).length })
          } else if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
            // Cut the selected words from the video (the whole line with no selection).
            e.preventDefault()
            const [from, to] = selectionIn(el) ?? []
            actions.onCut(id, text, from, to)
          } else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey && text === segment.text) {
            // Nothing typed here yet: undo the last transcript edit instead.
            e.preventDefault()
            actions.onUndo()
          }
        }}
      >
        {segment.text}
      </div>
      </div>
      <span className="seg-tools">
        {hasSpeakers && !turn && picker('spk spk-mini')}
        {!isLast && (
          <button onClick={() => actions.onMergeNext(id, segment.text)} title="Join with the next line" aria-label="Join with next line">
            <Merge />
          </button>
        )}
        <button
          className={cut !== 'none' ? 'on' : undefined}
          // Keep the selection in the line: it says which words to cut.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            const el = e.currentTarget.closest('.seg')?.querySelector<HTMLElement>('.text')
            const [from, to] = (el && selectionIn(el)) ?? []
            actions.onCut(id, el?.textContent ?? segment.text, from, to)
          }}
          title={`${cut === 'all' ? 'Put this line back in the video' : 'Cut the selected words from the video, or the whole line'} (${navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+'}⇧X)`}
          aria-label={cut === 'all' ? 'Put line back' : 'Cut from video'}
        >
          <Scissors />
        </button>
        <button className="danger" onClick={() => actions.onDelete(id)} title="Delete this line" aria-label="Delete line">
          <Trash2 />
        </button>
      </span>
    </li>
  )
})

const normText = (t: string) => t.replace(/\s+/g, ' ').trim()
/** Caret offset in the raw text → offset in the whitespace-normalised text. */
const normOffset = (t: string, caret: number) => t.slice(0, caret).replace(/\s+/g, ' ').trimStart().length

/** The selected characters inside `el`, or null when nothing in it is selected. */
function selectionIn(el: HTMLElement): [number, number] | null {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || sel.isCollapsed || !el.contains(sel.anchorNode) || !el.contains(sel.focusNode)) return null
  const r = sel.getRangeAt(0)
  const pre = r.cloneRange()
  pre.selectNodeContents(el)
  pre.setEnd(r.startContainer, r.startOffset)
  const from = pre.toString().length
  return [from, from + r.toString().length]
}

function getCaret(el: HTMLElement): number {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return -1
  const r = sel.getRangeAt(0)
  const pre = r.cloneRange()
  pre.selectNodeContents(el)
  pre.setEnd(r.endContainer, r.endOffset)
  return pre.toString().length
}

function setCaret(el: HTMLElement, offset: number) {
  el.focus()
  const node = el.firstChild
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  if (node && node.nodeType === Node.TEXT_NODE) range.setStart(node, Math.min(offset, node.textContent?.length ?? 0))
  else range.setStart(el, 0)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}
