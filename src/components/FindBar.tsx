import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { findMatches } from '../lib/find'
import type { Segment } from '../lib/types'

interface Props {
  segments: Segment[]
  onReplaceOne: (id: string, offset: number, length: number, replacement: string) => void
  onReplaceAll: (query: string, replacement: string, matchCase: boolean) => number
  onClose: () => void
}

const highlights = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights
const HighlightCtor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight

/** Find and replace across the transcript. Matches are highlighted in place. */
export function FindBar({ segments, onReplaceOne, onReplaceAll, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [index, setIndex] = useState(0)
  const [note, setNote] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => inputRef.current?.focus(), [])

  const matches = useMemo(
    () => segments.flatMap((s) => findMatches(s.text, query, matchCase).map((offset) => ({ id: s.id, offset }))),
    [segments, query, matchCase],
  )
  const current = matches.length ? Math.min(index, matches.length - 1) : -1

  // Paint all matches, and the current one more strongly.
  useEffect(() => {
    if (!highlights || !HighlightCtor) return
    const all: Range[] = []
    let cur: Range | null = null
    matches.forEach((m, i) => {
      const el = document.querySelector<HTMLElement>(`.transcript [data-id="${m.id}"] .text`)
      const node = el?.firstChild
      if (!node || node.nodeType !== Node.TEXT_NODE || m.offset + query.length > (node.textContent?.length ?? 0)) return
      const r = document.createRange()
      r.setStart(node, m.offset)
      r.setEnd(node, m.offset + query.length)
      if (i === current) cur = r
      else all.push(r)
    })
    highlights.set('find', new HighlightCtor(...all))
    if (cur) highlights.set('find-current', new HighlightCtor(cur))
    else highlights.delete('find-current')
    return () => {
      highlights.delete('find')
      highlights.delete('find-current')
    }
  }, [matches, current, query.length])

  // Bring the current match into view.
  useEffect(() => {
    if (current < 0) return
    document.querySelector(`.transcript [data-id="${matches[current].id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [current, matches])

  const step = (d: number) => matches.length && setIndex((current + d + matches.length) % matches.length)

  return (
    <div
      className="find-bar"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <input
        ref={inputRef}
        placeholder="Find"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
          setNote('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            step(e.shiftKey ? -1 : 1)
          }
        }}
        aria-label="Find in transcript"
      />
      <span className="muted small find-count">{query ? (matches.length ? `${current + 1} of ${matches.length}` : 'No matches') : ''}</span>
      <button onClick={() => step(-1)} disabled={!matches.length} className="ghost icon" title="Previous (Shift+Enter)" aria-label="Previous match">
        <ChevronUp />
      </button>
      <button onClick={() => step(1)} disabled={!matches.length} className="ghost icon" title="Next (Enter)" aria-label="Next match">
        <ChevronDown />
      </button>
      <label className="small find-case">
        <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Aa
      </label>
      <input placeholder="Replace with" value={replacement} onChange={(e) => setReplacement(e.target.value)} aria-label="Replace with" />
      <button
        disabled={current < 0}
        onClick={() => {
          const m = matches[current]
          onReplaceOne(m.id, m.offset, query.length, replacement)
        }}
      >
        Replace
      </button>
      <button
        disabled={!matches.length}
        onClick={() => {
          const n = onReplaceAll(query, replacement, matchCase)
          setNote(`Replaced ${n}`)
        }}
      >
        Replace all
      </button>
      {note && <span className="muted small">{note}</span>}
      <button className="find-close ghost icon" onClick={onClose} title="Close (Esc)" aria-label="Close find">
        <X />
      </button>
    </div>
  )
}
