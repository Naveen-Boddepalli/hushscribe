import { Languages, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { languageLabel, OPUS_MODEL_MB, opusRoute, planTranslation, translateTexts, TRANSLATION_LANGUAGES, type Plan, type Progress } from '../lib/translate'
import type { Segment } from '../lib/types'
import { Dialog } from '../ui/Dialog'

const STORE = 'hushscribe.translateTo'
/** No word from the browser's translator for this long: offer the downloadable model instead. */
const STALL_MS = 30_000

function storedTarget(from: string): string {
  let t: string | null = null
  try {
    t = localStorage.getItem(STORE)
  } catch {
    // Storage blocked: use the default.
  }
  return t && t !== from ? t : from === 'en' ? 'es' : 'en'
}

function describe(plan: Plan | null, from: string, to: string): string {
  if (!plan) return 'Checking what this browser can do…'
  if (plan.engine === 'browser')
    return plan.ready
      ? "Uses your browser's built-in translator, on this device."
      : `Uses your browser's built-in translator, on this device. It downloads the ${languageLabel(to)} language pack once.`
  if (plan.engine === 'opus')
    return plan.models.length === 1
      ? `Downloads a translation model once (about ${OPUS_MODEL_MB} MB), then runs on this device.`
      : `Goes through English with two translation models (about ${plan.models.length * OPUS_MODEL_MB} MB, once), then runs on this device.`
  return `This browser can't translate ${languageLabel(from)} into ${languageLabel(to)}. Chrome or Edge on a computer can translate many more languages.`
}

/** Pick a language and translate every line; the caller turns the result into a new project. */
export function TranslateDialog({ from, segments, onDone, onClose }: { from: string; segments: Segment[]; onDone: (texts: string[], to: string) => void; onClose: () => void }) {
  const [to, setTo] = useState(() => storedTarget(from))
  const [plan, setPlan] = useState<Plan | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [engine, setEngine] = useState<Plan['engine'] | null>(null)
  const [stalled, setStalled] = useState(false)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    let stale = false
    void planTranslation(from, to).then((p) => !stale && setPlan(p))
    return () => {
      stale = true
      setPlan(null)
    }
  }, [from, to])
  // Closing the dialog stops a translation in progress.
  useEffect(() => () => abort.current?.abort(), [])
  // The browser's translator can sit on "downloading" without a word (no
  // network, or a pack the browser won't fetch). Any progress resets the clock.
  useEffect(() => {
    if (engine !== 'browser' || !progress) return
    const t = setTimeout(() => setStalled(true), STALL_MS)
    return () => clearTimeout(t)
  }, [engine, progress])

  const start = (use: Plan | null = plan) => {
    if (!use || use.engine === 'none') return
    try {
      localStorage.setItem(STORE, to)
    } catch {
      // Not remembered; fine.
    }
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    setError(null)
    setStalled(false)
    setEngine(use.engine)
    setProgress({ phase: use.engine === 'browser' && use.ready ? 'translate' : 'download', fraction: null })
    const onProgress = (p: Progress) => {
      if (ac.signal.aborted) return
      setStalled(false)
      setProgress(p)
    }
    // Called straight from the click: the browser's translator may need the gesture to download.
    translateTexts(segments.map((s) => s.text), from, to, use, onProgress, ac.signal).then(
      (texts) => !ac.signal.aborted && onDone(texts, to),
      (err) => {
        if (ac.signal.aborted) return
        console.error(err)
        setProgress(null)
        setEngine(null)
        setError(err instanceof Error ? err.message : String(err))
      },
    )
  }
  const fallback = stalled ? opusRoute(from, to) : null

  const working = progress !== null
  const pct = progress?.fraction != null ? Math.round(progress.fraction * 100) : null
  const label =
    progress?.phase === 'download'
      ? `Downloading${pct != null ? ` · ${pct}%` : '…'}`
      : `Translating ${segments.length} lines${pct != null ? ` · ${pct}%` : '…'}`

  return (
    <Dialog onClose={onClose} label="Translate" className="sheet translate">
      <div className="sheet-h">
        <h2>
          <Languages /> Translate the transcript
        </h2>
        <button className="ghost icon" onClick={onClose} aria-label="Close">
          <X />
        </button>
      </div>
      <div className="translate-body">
        <label className="field">
          From {languageLabel(from)} into
          <select value={to} onChange={(e) => setTo(e.target.value)} disabled={working} autoFocus>
            {TRANSLATION_LANGUAGES.filter(([c]) => c !== from).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">{describe(plan, from, to)}</p>
        <p className="hint">
          A new transcript is made with the same recording, timings and speakers. Each line is translated on its own, so read it through before you publish.
        </p>
        {working && (
          <div className="translate-progress" role="status">
            <span className="step-bar">{pct == null ? <i className="indeterminate" /> : <i style={{ '--p': progress.fraction } as React.CSSProperties} />}</span>
            <span className="small muted tnum">{label}</span>
          </div>
        )}
        {stalled && (
          <div className="translate-stalled" role="status">
            <p className="hint">The browser hasn't started on its language pack. It may be offline or busy.</p>
            {fallback && (
              <button onClick={() => start({ engine: 'opus', models: fallback })}>
                Use the downloadable model instead (about {fallback.length * OPUS_MODEL_MB} MB)
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="translate-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="translate-actions">
        <button className="ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="primary" onClick={() => start()} disabled={working || !plan || plan.engine === 'none'}>
          <Languages /> Translate into {languageLabel(to)}
        </button>
      </div>
    </Dialog>
  )
}
