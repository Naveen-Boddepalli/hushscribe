import { Copy, Download, ListTree, RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { chapterCount, chaptersText } from '../lib/chapters'
import { formatClock } from '../lib/export'
import { actionItems, embedModel, LOCAL_LLM, planSummary, summarize, type Summary, type SummaryPlan, type SummaryProgress } from '../lib/summarize'
import type { Segment } from '../lib/types'
import { toast } from '../ui/toast'

/** No word from the browser's model for this long: offer the local one instead. */
const STALL_MS = 30_000

interface Props {
  summary?: Summary
  segments: Segment[]
  duration: number
  language: string
  disabled: boolean
  onSummary: (s: Summary) => void
  onSeek: (t: number) => void
  onRename: (index: number, title: string) => void
  onSave: () => void
}

function describe(plan: SummaryPlan | null, language: string, chapters: boolean): string {
  const topic = chapters ? ` Chapters use a small topic model (about ${embedModel(language).mb} MB, once).` : ''
  if (!plan) return 'Checking what this browser can do…'
  if (plan.engine === 'browser') return `Written by your browser's built-in model, on this device${plan.ready ? '' : '. It downloads the model once'}.${topic}`
  if (plan.engine === 'local') return `Written by a small model on your graphics card (Qwen2.5, about ${LOCAL_LLM.mb} MB, once). It runs on this device.${topic}`
  return chapters
    ? `This browser has no model to write a summary, so you get chapters named by their keywords (topic model about ${embedModel(language).mb} MB, once).`
    : "This browser has no model to write a summary. Chrome on a computer, or a browser with WebGPU, can."
}

const copy = (text: string, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast({ kind: 'ok', title: `${what} copied` }),
    () => toast({ kind: 'error', title: `Couldn't copy the ${what.toLowerCase()}` }),
  )

/** Summary, key points and chapters for the transcript, made on this device. */
export function SummaryPanel({ summary, segments, duration, language, disabled, onSummary, onSeek, onRename, onSave }: Props) {
  const [plan, setPlan] = useState<SummaryPlan | null>(null)
  const [progress, setProgress] = useState<SummaryProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [engine, setEngine] = useState<SummaryPlan['engine'] | null>(null)
  const [stalled, setStalled] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const actions = useMemo(() => disabled ? [] : actionItems(segments, language), [disabled, segments, language])
  const chapters = chapterCount(duration) > 0

  useEffect(() => {
    let stale = false
    void planSummary(language).then((p) => !stale && setPlan(p))
    return () => {
      stale = true
    }
  }, [language])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (engine !== 'browser' || !progress) return
    const t = setTimeout(() => setStalled(true), STALL_MS)
    return () => clearTimeout(t)
  }, [engine, progress])

  const start = (use: SummaryPlan | null = plan) => {
    if (!use) return
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    setError(null)
    setStalled(false)
    setEngine(use.engine)
    setProgress({ label: 'Starting', fraction: null })
    const onProgress = (p: SummaryProgress) => {
      if (ac.signal.aborted) return
      setStalled(false)
      setProgress(p)
    }
    // Straight from the click: the browser's model may need the gesture to download.
    summarize(segments, duration, language, use, onProgress, ac.signal).then(
      (s) => {
        if (ac.signal.aborted) return
        setProgress(null)
        setEngine(null)
        onSummary(s)
      },
      (err) => {
        if (ac.signal.aborted) return
        console.error(err)
        setProgress(null)
        setEngine(null)
        setError(err instanceof Error ? err.message : String(err))
      },
    )
  }
  const cancel = () => {
    abort.current?.abort()
    setProgress(null)
    setEngine(null)
    setStalled(false)
  }

  const working = progress !== null
  const pct = progress?.fraction != null ? Math.round(progress.fraction * 100) : null
  const canLocal = typeof navigator !== 'undefined' && 'gpu' in navigator

  return (
    <section className="panel summary-panel">
      {!summary && !working && <p className="muted">A short summary and the key points{chapters ? ', plus chapters you can paste into a YouTube description' : ''}.</p>}
      <p className="hint">{describe(plan, language, chapters)}</p>

      <div className="sum-actions">
        {working ? (
          <button onClick={cancel}>
            <span className="spinner" /> Cancel
          </button>
        ) : (
          <button className={summary ? undefined : 'primary'} onClick={() => start()} disabled={disabled || !plan || (plan.engine === 'keywords' && !chapters)}>
            {summary ? <RefreshCw /> : <Sparkles />} {summary ? 'Summarize again' : 'Summarize'}
          </button>
        )}
      </div>

      {working && (
        <div className="translate-progress" role="status">
          <span className="step-bar">{pct == null ? <i className="indeterminate" /> : <i style={{ '--p': progress.fraction } as React.CSSProperties} />}</span>
          <span className="small muted tnum">
            {progress.label}
            {pct != null && progress.label !== 'Done' ? ` · ${pct}%` : '…'}
          </span>
        </div>
      )}
      {stalled && (
        <div className="translate-stalled" role="status">
          <p className="hint">The browser hasn't started on its model. It may be offline, busy, or short of disk space.</p>
          {canLocal && <button onClick={() => start({ engine: 'local' })}>Use the local model instead (about {LOCAL_LLM.mb} MB)</button>}
        </div>
      )}
      {error && (
        <p className="translate-error" role="alert">
          {error}
        </p>
      )}

      {actions.length > 0 && !working && (
        <div className="sum-block">
          <div className="panel-h">
            <h3>Possible action items</h3>
            <button className="ghost icon sm" aria-label="Copy action items" onClick={() => copy(actions.map(a => `- [ ] ${formatClock(a.start)} ${a.text}`).join('\n'), 'Action items')}>
              <Copy />
            </button>
          </div>
          <ol className="sum-chapters">
            {actions.map((a, i) => (
              <li key={i}>
                <button className="ts" onClick={() => onSeek(a.start)}>{formatClock(a.start)}</button>
                <span>{a.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {summary && !working && (
        <>
          {summary.tldr && (
            <div className="sum-block">
              <div className="panel-h">
                <h3>Summary</h3>
                <button className="ghost icon sm" onClick={() => copy([summary.tldr, '', ...summary.points.map((p) => `- ${p}`)].join('\n'), 'Summary')} title="Copy the summary and key points" aria-label="Copy the summary">
                  <Copy />
                </button>
              </div>
              <p className="sum-tldr">{summary.tldr}</p>
            </div>
          )}
          {summary.points.length > 0 && (
            <div className="sum-block">
              <h3>Key points</h3>
              <ul className="sum-points">
                {summary.points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {summary.chapters.length > 0 && (
            <div className="sum-block">
              <div className="panel-h">
                <h3>
                  <ListTree /> Chapters
                </h3>
                <button className="ghost icon sm" onClick={() => copy(chaptersText(summary.chapters), 'Chapters')} title="Copy as YouTube chapters (0:00 Title)" aria-label="Copy the chapters">
                  <Copy />
                </button>
              </div>
              <ol className="sum-chapters">
                {summary.chapters.map((c, i) => (
                  <li key={i}>
                    <button className="ts" onClick={() => onSeek(c.start)} title={`Play from ${formatClock(c.start)}`}>
                      {formatClock(c.start)}
                    </button>
                    <input value={c.title} onChange={(e) => onRename(i, e.target.value)} aria-label={`Title of chapter ${i + 1}`} />
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="sum-actions">
            <button className="ghost" onClick={onSave}>
              <Download /> Save as Markdown
            </button>
          </div>
          {summary.engine === 'keywords' && <p className="hint">Chapter titles are keywords. Click one to rename it.</p>}
          {summary.engine === 'local' && <p className="hint">A small model wrote this. Check names and numbers against the transcript.</p>}
        </>
      )}
    </section>
  )
}
