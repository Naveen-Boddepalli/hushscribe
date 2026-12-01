import { Film, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from '../ui/toast'
import type { CaptionSettings } from '../lib/captionStyle'
import { downloadBlob, formatClock, stripExt } from '../lib/export'
import type { Project, Speaker } from '../lib/types'

type State =
  | { kind: 'idle' }
  | { kind: 'working'; progress: number }
  | { kind: 'done'; seconds: number; mb: number }
  | { kind: 'error'; message: string }

export const BURN_EVENT = 'hushscribe:burn'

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
      toast({
        kind: 'ok',
        title: 'Captioned MP4 saved',
        sub: `Exported in ${formatClock(r.ms / 1000)} · ${(r.blob.size / 1e6).toFixed(1)} MB · no watermark`,
        action: { label: 'Copy credit line', run: copyCredit },
        duration: 9000,
      })
    } catch (err) {
      if (ac.signal.aborted) return setState({ kind: 'idle' })
      console.error(err)
      const message = err instanceof Error ? err.message : String(err)
      setState({ kind: 'error', message })
      toast({ kind: 'error', title: 'MP4 export failed', sub: message })
    }
  }

  const working = state.kind === 'working'
  // The command palette asks for an export with this event.
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  const ready = !disabled && !working && project.segments.length > 0
  useEffect(() => {
    if (!ready) return
    const on = () => void runRef.current()
    window.addEventListener(BURN_EVENT, on)
    return () => window.removeEventListener(BURN_EVENT, on)
  }, [ready])
  return (
    <>
      {working ? (
        <button className="burn-progress" onClick={() => abort.current?.abort()} title="Cancel the MP4 export">
          <span className="ring" style={{ '--p': state.progress } as React.CSSProperties} />
          <span className="tnum">{Math.round(state.progress * 100)}%</span>
          <X />
        </button>
      ) : (
        <button
          className="primary"
          disabled={disabled || project.segments.length === 0}
          onClick={run}
          title="Re-encode the video with the captions drawn into it, as previewed"
        >
          <Film /> <span className="label">MP4 with captions</span>
        </button>
      )}
    </>
  )
}

/** The video never carries a watermark. This optional line is for the post's description, only if you want it. */
const CREDIT = `Captions made with Hushscribe, free and private: ${location.origin}`
const copyCredit = () => void navigator.clipboard.writeText(CREDIT).then(() => toast({ title: 'Credit line copied', sub: 'Optional. Nothing is added to the video.', kind: 'ok' }))
