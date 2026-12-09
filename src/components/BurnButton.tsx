import { Film, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from '../ui/toast'
import type { CaptionSettings } from '../lib/captionStyle'
import { formatClock, stripExt } from '../lib/export'
import { chooseDestination, discard, writeTo } from '../lib/save'
import type { Cut } from '../lib/cuts'
import type { RenderMode } from '../lib/burn'
import type { Project, Speaker } from '../lib/types'

type State =
  | { kind: 'idle' }
  | { kind: 'working'; progress: number }
  | { kind: 'done'; seconds: number; mb: number }
  | { kind: 'error'; message: string }

/** Ask for an export with `new CustomEvent(BURN_EVENT, { detail: mode })` (default 'captions'). */
export const BURN_EVENT = 'hushscribe:burn'

const OUTPUT: Record<RenderMode, { suffix: string; description: string; mime: string; ext: string; title: string; failed: string }> = {
  captions: { suffix: '-captioned', description: 'MP4 video', mime: 'video/mp4', ext: 'mp4', title: 'Captioned MP4 saved', failed: 'MP4 export failed' },
  video: { suffix: '-edited', description: 'MP4 video', mime: 'video/mp4', ext: 'mp4', title: 'Edited video saved', failed: 'Video export failed' },
  audio: { suffix: '-edited', description: 'M4A audio', mime: 'audio/mp4', ext: 'm4a', title: 'Edited audio saved', failed: 'Audio export failed' },
}

interface Props {
  project: Project
  settings: CaptionSettings
  speakers?: Speaker[]
  /** Parts left out of the export. */
  cuts: Cut[]
  isVideo: boolean
  disabled: boolean
}

/**
 * Export media: an MP4 with the captions burned into the picture, exactly as
 * previewed (the button, for videos), or the edited video or audio without
 * captions (asked for from the Export menu). Cut parts are left out.
 */
export function BurnButton({ project, settings, speakers, cuts, isVideo, disabled }: Props) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)

  const run = async (mode: RenderMode = 'captions') => {
    const out = OUTPUT[mode]
    // Ask where to save first, while the click still counts as a user gesture:
    // the export takes a while and the browser won't open the dialog after it.
    const dest = await chooseDestination(`${stripExt(project.name)}${out.suffix}.${out.ext}`, { description: out.description, mime: out.mime, ext: out.ext })
    if (!dest) return
    setState({ kind: 'working', progress: 0 })
    const ac = new AbortController()
    abort.current = ac
    let written = false
    try {
      // Loaded on demand: the muxer is only needed for this export.
      const { renderMedia, canBurn, canRenderAudio } = await import('../lib/burn')
      if (mode === 'audio' ? !(await canRenderAudio()) : !(await canBurn()))
        throw new Error(`This browser cannot encode ${mode === 'audio' ? 'audio' : 'video (no WebCodecs H.264)'}. Try a recent Chrome, Edge or Safari${mode === 'captions' ? ', or export ASS for a video editor' : ''}.`)
      const r = await renderMedia(project.media, mode, { segments: project.segments, settings, speakers, cuts }, (progress) => setState({ kind: 'working', progress }), ac.signal)
      if (ac.signal.aborted) {
        void discard(dest)
        return setState({ kind: 'idle' })
      }
      const saved = await writeTo(dest, r.blob)
      written = true
      console.info(`Rendered ${mode}: ${r.width}×${r.height}, ${(r.ms / 1000).toFixed(1)} s, ${(r.blob.size / 1e6).toFixed(1)} MB`)
      setState({ kind: 'done', seconds: r.ms / 1000, mb: r.blob.size / 1e6 })
      toast({
        kind: 'ok',
        title: saved.where === 'file' ? `Saved ${saved.saved}` : out.title,
        sub: `Exported in ${formatClock(r.ms / 1000)} · ${(r.blob.size / 1e6).toFixed(1)} MB${mode === 'captions' ? ' · no watermark' : ''}`,
        ...(mode === 'captions' ? { action: { label: 'Copy credit line', run: copyCredit } } : null),
        duration: 9000,
      })
    } catch (err) {
      if (!written) void discard(dest)
      if (ac.signal.aborted) return setState({ kind: 'idle' })
      console.error(err)
      const message = err instanceof Error ? err.message : String(err)
      setState({ kind: 'error', message })
      toast({ kind: 'error', title: out.failed, sub: message })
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
    const on = (e: Event) => void runRef.current((e as CustomEvent<RenderMode | undefined>).detail ?? 'captions')
    window.addEventListener(BURN_EVENT, on)
    return () => window.removeEventListener(BURN_EVENT, on)
  }, [ready])
  return (
    <>
      {working ? (
        <button className="burn-progress" onClick={() => abort.current?.abort()} title="Cancel the export">
          <span className="ring" style={{ '--p': state.progress } as React.CSSProperties} />
          <span className="tnum">{Math.round(state.progress * 100)}%</span>
          <X />
        </button>
      ) : (
        isVideo && (
          <button
            className="primary"
            disabled={disabled || project.segments.length === 0}
            onClick={() => run()}
            title={`Re-encode the video with the captions drawn into it, as previewed${cuts.length ? ', leaving out the cut parts' : ''}`}
          >
            <Film /> <span className="label">MP4 with captions</span>
          </button>
        )
      )}
    </>
  )
}

/** The video never carries a watermark. This optional line is for the post's description, only if you want it. */
const CREDIT = `Captions made with Hushscribe, free and private: ${location.origin}`
const copyCredit = () => void navigator.clipboard.writeText(CREDIT).then(() => toast({ title: 'Credit line copied', sub: 'Optional. Nothing is added to the video.', kind: 'ok' }))
