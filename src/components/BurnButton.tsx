import { useState } from 'react'
import { downloadBlob, formatClock, stripExt } from '../lib/export'
import type { Project } from '../lib/types'

type State =
  | { kind: 'idle' }
  | { kind: 'working'; progress: number }
  | { kind: 'done'; seconds: number; mb: number }
  | { kind: 'error'; message: string }

/** Experimental: export an MP4 with the captions burned into the picture. */
export function BurnButton({ project, disabled }: { project: Project; disabled: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' })

  const run = async () => {
    setState({ kind: 'working', progress: 0 })
    try {
      // Loaded on demand: the muxer is only needed for this export.
      const { burnCaptions, canBurn } = await import('../lib/burn')
      if (!(await canBurn())) throw new Error('This browser cannot encode video (WebCodecs H.264 is missing)')
      const r = await burnCaptions(project.media, project.segments, (progress) =>
        setState({ kind: 'working', progress }),
      )
      downloadBlob(r.blob, `${stripExt(project.name)}-captioned.mp4`)
      console.info(`Burned captions: ${r.width}×${r.height}, ${(r.ms / 1000).toFixed(1)} s, ${(r.blob.size / 1e6).toFixed(1)} MB`)
      setState({ kind: 'done', seconds: r.ms / 1000, mb: r.blob.size / 1e6 })
    } catch (err) {
      console.error(err)
      setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const working = state.kind === 'working'
  return (
    <>
      <button
        disabled={disabled || working || project.segments.length === 0}
        onClick={run}
        title="Re-encode the video with captions drawn into it (beta)"
      >
        {working ? `MP4 ${Math.round(state.progress * 100)}%` : 'MP4 with captions'}
      </button>
      {state.kind === 'done' && (
        <span className="muted small burn-note">
          Exported in {formatClock(state.seconds)} · {state.mb.toFixed(1)} MB
        </span>
      )}
      {state.kind === 'error' && <span className="small burn-note error-text">{state.message}</span>}
    </>
  )
}
