import { Users, X } from 'lucide-react'
import { useState } from 'react'
import { speakerColor } from '../lib/speakers'
import type { Speaker } from '../lib/types'

export type SpeakerJob =
  | { phase: 'idle' }
  | { phase: 'decoding' | 'loading' }
  | { phase: 'download'; loaded: number; total: number }
  | { phase: 'segment' | 'embed'; fraction: number }
  | { phase: 'done'; seconds: number; found: number }
  | { phase: 'error'; message: string }

interface Props {
  speakers: Speaker[]
  /** Lines per speaker id. */
  counts: Map<string, number>
  job: SpeakerJob
  disabled: boolean
  onFind: (count?: number) => void
  onCancel: () => void
  onRename: (id: string, name: string) => void
  onMerge: (from: string, into: string) => void
  onClear: () => void
}

const working = (j: SpeakerJob) => j.phase === 'decoding' || j.phase === 'loading' || j.phase === 'download' || j.phase === 'segment' || j.phase === 'embed'

function status(j: SpeakerJob): string {
  switch (j.phase) {
    case 'decoding':
      return 'Reading audio…'
    case 'loading':
      return 'Loading speaker models…'
    case 'download':
      return j.total ? `Downloading speaker models (~32 MB, once): ${Math.round((j.loaded / j.total) * 100)}%` : 'Downloading speaker models…'
    case 'segment':
      return `Finding who speaks when: ${Math.round(j.fraction * 100)}%`
    case 'embed':
      return `Telling voices apart: ${Math.round(j.fraction * 100)}%`
    case 'done':
      return `Found ${j.found} speaker${j.found === 1 ? '' : 's'} in ${j.seconds.toFixed(0)} s.`
    case 'error':
      return j.message
    default:
      return ''
  }
}

/** Find speakers in the recording, then rename or merge them. */
export function SpeakersPanel({ speakers, counts, job, disabled, onFind, onCancel, onRename, onMerge, onClear }: Props) {
  const [count, setCount] = useState(0)
  const busy = working(job)
  return (
    <section className="panel speakers-panel">
      {speakers.length === 0 && !busy && <p className="muted">Label who said what. Runs on this device in a few seconds.</p>}
      <div className="spk-find">
        <label className="small">
          How many?
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            <option value={0}>Detect</option>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {busy ? (
          <button onClick={onCancel}>
            <span className="spinner" /> Cancel
          </button>
        ) : (
          <button className={speakers.length ? undefined : 'primary'} onClick={() => onFind(count || undefined)} disabled={disabled}>
            <Users /> {speakers.length ? 'Find again' : 'Find speakers'}
          </button>
        )}
        {speakers.length > 0 && !busy && (
          <button className="ghost" onClick={onClear} title="Remove speaker labels from every line">
            <X /> Clear
          </button>
        )}
      </div>
      {job.phase !== 'idle' && <p className={`small ${job.phase === 'error' ? 'error-text' : 'muted'}`}>{status(job)}</p>}
      {busy && (
        <div className="spk-progress">
          <i style={{ width: `${Math.round(fraction(job) * 100)}%` }} />
        </div>
      )}
      {speakers.length > 0 && (
        <ul className="spk-list">
          {speakers.map((sp) => (
            <li key={sp.id}>
              <span className="spk-avatar" style={{ background: speakerColor(speakers, sp.id) }} aria-hidden>
                {initials(sp.name)}
              </span>
              <input value={sp.name} onChange={(e) => onRename(sp.id, e.target.value)} aria-label={`Name for ${sp.name}`} maxLength={40} />
              <span className="muted small">{counts.get(sp.id) ?? 0} lines</span>
              {speakers.length > 1 && (
                <select
                  value=""
                  onChange={(e) => e.target.value && onMerge(sp.id, e.target.value)}
                  aria-label={`Merge ${sp.name} into another speaker`}
                  title="Same person? Merge into…"
                >
                  <option value="">Merge into…</option>
                  {speakers
                    .filter((o) => o.id !== sp.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="hint">
        Runs on this device. Pick the number of speakers if detection gets it wrong; fix single lines from the transcript. Models: pyannote
        segmentation 3.0 (MIT) and WeSpeaker ResNet34 (
        <a href="https://github.com/wenet-e2e/wespeaker" target="_blank" rel="noreferrer">
          WeNet
        </a>
        , CC BY 4.0).
      </p>
    </section>
  )
}

/** Rough overall progress across the speaker-finding steps. */
function fraction(j: SpeakerJob): number {
  switch (j.phase) {
    case 'download':
      return j.total ? (j.loaded / j.total) * 0.3 : 0.1
    case 'segment':
      return 0.3 + j.fraction * 0.35
    case 'embed':
      return 0.65 + j.fraction * 0.35
    default:
      return 0.05
  }
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (/^\d+$/.test(w) ? w : w[0]))
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?'
