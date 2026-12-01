import { useRef, useState } from 'react'
import type { CaptionSettings } from '../lib/captionStyle'
import { downloadBlob, formatClock, stripExt } from '../lib/export'
import type { Project, Speaker } from '../lib/types'

type State =
  | { kind: 'idle' }
  | { kind: 'working'; progress: number }
  | { kind: 'done'; seconds: number; mb: number }
  | { kind: 'error'; message: string }

/** Export an MP4 with the captions burned into the picture, exactly as previewed. */
export function BurnButton({ project, settings, speakers, disabled }: { project: Project; settings: CaptionSettings; speakers?: Speaker[]; disabled: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)

  const run = async () => {
    setState({ kind: 'working', progress: 0 })
    const ac = new AbortController()
    abort.current = ac
    try {
      // Loaded on demand: the muxer is only needed for this export.
      const { burnCaptions, canBurn } = await import('../lib/burn')
      if (!(await canBurn())) throw new Error('This browser cannot encode video (no WebCodecs H.264). Try a recent Chrome, Edge or Safari, or export ASS for a video editor.')
      const r = await burnCaptions(project.media, project.segments, settings, (progress) => setState({ kind: 'working', progress }), ac.signal, speakers)
      if (ac.signal.aborted) return setState({ kind: 'idle' })
      downloadBlob(r.blob, `${stripExt(project.name)}-captioned.mp4`)
      console.info(`Burned captions: ${r.width}×${r.height}, ${(r.ms / 1000).toFixed(1)} s, ${(r.blob.size / 1e6).toFixed(1)} MB`)
      setState({ kind: 'done', seconds: r.ms / 1000, mb: r.blob.size / 1e6 })
    } catch (err) {
      if (ac.signal.aborted) return setState({ kind: 'idle' })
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
        title="Re-encode the video with the captions drawn into it, as previewed"
      >
        {working ? `MP4 ${Math.round(state.progress * 100)}%` : 'MP4 with captions'}
      </button>
      {working && <button onClick={() => abort.current?.abort()}>Cancel</button>}
      {state.kind === 'done' && (
        <span className="muted small burn-note">
          Exported in {formatClock(state.seconds)} · {state.mb.toFixed(1)} MB · <CreditButton />
        </span>
      )}
      {state.kind === 'error' && <span className="small burn-note error-text">{state.message}</span>}
    </>
  )
}

/** The video never carries a watermark. This optional line is for the post's description, only if you want it. */
const CREDIT = `Captions made with Hushscribe, free and private: ${location.origin}`

function CreditButton() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="link small"
      title={`Copies “${CREDIT}” for your video description. Optional; nothing is added to the video.`}
      onClick={() =>
        void navigator.clipboard.writeText(CREDIT).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
      }
    >
      {copied ? 'Copied' : 'Copy a credit line (optional)'}
    </button>
  )
}
