import { Check, CircleAlert, CircleCheck, CirclePause, Clock } from 'lucide-react'
import { formatClock } from '../lib/export'
import type { Project } from '../lib/types'

export type Phase = 'idle' | 'live' | 'decoding' | 'loading' | 'finding' | 'transcribing' | 'done' | 'cancelled' | 'error'

export interface Job {
  phase: Phase
  projectId: string | null
  download?: { loaded: number; total: number }
  /** Wall-clock start of transcription and the audio position it started from. */
  startedAt?: number
  startedFrom?: number
  /** Wall-clock time of the latest progress update, for the ETA. */
  lastUpdate?: number
  error?: string
  vadProgress?: number
  /** Seconds of audio the VAD marked as speech. */
  speechSeconds?: number
  /** Run summary shown when a job finishes. */
  elapsed?: number
  audioSeconds?: number
  model?: string
  device?: string
}

const STEPS: { phase: Phase; label: string }[] = [
  { phase: 'decoding', label: 'Read audio' },
  { phase: 'loading', label: 'Load model' },
  { phase: 'finding', label: 'Find speech' },
  { phase: 'transcribing', label: 'Transcribe' },
]

const mb = (b: number) => (b / 1e6).toFixed(0)

/** Progress of the current run: a four-step bar, live numbers, then a summary when it finishes. */
export function JobStatus({ job, project }: { job: Job; project: Project }) {
  const mine = job.projectId === project.id
  // The live panel shows its own progress.
  if (mine && job.phase === 'live') return null
  if (!mine || job.phase === 'idle') {
    if (project.complete) return null
    // A live recording the page was closed on: the text survived, the sound didn't.
    if (!project.media.size)
      return (
        <p className="status job-line">
          <CircleAlert /> The page closed before this recording was saved. The text heard until then is kept.
        </p>
      )
    return (
      <p className="status job-line">
        <Clock /> Transcribed {formatClock(project.processedSeconds)} of {formatClock(project.duration)}.
      </p>
    )
  }

  switch (job.phase) {
    case 'decoding':
    case 'loading':
    case 'finding':
    case 'transcribing':
      return <Running job={job} project={project} />
    case 'done':
      return (
        <div className="card job done-card status ok">
          <div className="job-main">
            <span className="done-icon">
              <CircleCheck />
            </span>
            <div className="grow">
              <p className="job-title">Transcript ready</p>
              <p className="job-sub">Click any line to edit it, then export.</p>
            </div>
          </div>
          {job.elapsed !== undefined && job.audioSeconds !== undefined && job.elapsed > 0 && (
            <>
              <div className="job-stats">
                <div className="stat">
                  <b>{formatClock(job.audioSeconds)}</b>
                  <span>of audio</span>
                </div>
                <div className="stat">
                  <b>{formatClock(job.elapsed)}</b>
                  <span>taken</span>
                </div>
                <div className="stat">
                  <b>{(job.audioSeconds / job.elapsed).toFixed(1)}×</b>
                  <span>real time</span>
                </div>
              </div>
              <p className="muted small">
                {job.model} on {job.device === 'webgpu' ? 'WebGPU' : 'WASM'}
                {job.speechSeconds !== undefined && ` · ${formatClock(job.speechSeconds)} of speech`}
              </p>
            </>
          )}
        </div>
      )
    case 'cancelled':
      return (
        <p className="status job-line">
          <CirclePause /> Stopped. You can resume where it left off.
        </p>
      )
    case 'error':
      return (
        <p className="status error job-line">
          <CircleAlert /> Something went wrong: {job.error}
        </p>
      )
  }
}

function Running({ job, project }: { job: Job; project: Project }) {
  const at = STEPS.findIndex((s) => s.phase === job.phase)
  let title = ''
  let sub = ''
  let fraction: number | null = null
  let stats: [string, string][] | null = null

  switch (job.phase) {
    case 'decoding':
      title = 'Reading audio…'
      sub = 'Decoding the file on this device'
      break
    case 'loading': {
      const d = job.download
      fraction = d && d.total ? d.loaded / d.total : null
      title = fraction === null ? 'Loading model…' : 'Downloading model…'
      sub = fraction === null ? 'From this device’s cache' : `${mb(d!.loaded)} of ${mb(d!.total)} MB · only the first time`
      break
    }
    case 'finding':
      fraction = job.vadProgress ?? 0
      title = 'Finding speech…'
      sub = `${Math.round(fraction * 100)}% · skipping silence speeds things up`
      break
    case 'transcribing': {
      const done = project.processedSeconds
      const total = project.duration || 1
      const elapsed = ((job.lastUpdate ?? 0) - (job.startedAt ?? 0)) / 1000
      const speed = elapsed > 1 ? (done - (job.startedFrom ?? 0)) / elapsed : 0
      const remaining = speed > 0 ? (total - done) / speed : null
      fraction = done / total
      title = 'Transcribing…'
      sub = `${formatClock(done)} of ${formatClock(total)}`
      stats = [
        [`${Math.round(fraction * 100)}%`, 'done'],
        [remaining !== null ? formatClock(remaining) : '—', 'left'],
        [speed > 0 ? `${speed.toFixed(1)}×` : '—', 'real time'],
      ]
      break
    }
  }

  return (
    <div className="card job status" aria-live="polite">
      <ol className="steps" aria-label="Progress">
        {STEPS.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'active' : ''
          return (
            <li key={s.phase} className={`step ${state}`} aria-current={i === at ? 'step' : undefined}>
              <span className="step-bar">
                {i === at && fraction === null ? <i className="indeterminate" /> : <i style={{ '--p': i === at ? fraction ?? 0 : i < at ? 1 : 0 } as React.CSSProperties} />}
              </span>
              <span className="step-label">
                {i < at && <Check strokeWidth={3} />}
                {s.label}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="job-main">
        <span className="spinner" />
        <div className="grow">
          <p className="job-title">{title}</p>
          <p className="job-sub">{sub}</p>
        </div>
      </div>
      {stats && (
        <div className="job-stats">
          {stats.map(([value, label]) => (
            <div key={label} className="stat">
              <b>{value}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
