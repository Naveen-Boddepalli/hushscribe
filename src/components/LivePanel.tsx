import { Mic, MonitorUp, Square, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { formatClock } from '../lib/export'
import type { LiveCapture, LiveSource } from '../lib/liveCapture'

export interface LiveState {
  source: LiveSource
  capture: LiveCapture
  /** Seconds heard and seconds transcribed (or skipped) so far. */
  heard: number
  done: number
  /** Model download while it loads; null once it's ready. */
  loading: { loaded: number; total: number } | 'starting' | null
  stopping: boolean
}

/** Seconds behind before saying so. */
const BEHIND = 8

/** Takes the player's place while recording: time, a level meter, what's happening, and Stop. */
export function LivePanel({ live, onStop, onDiscard }: { live: LiveState; onStop: () => void; onDiscard: () => void }) {
  const meter = useRef<HTMLSpanElement>(null)
  const preview = useRef<HTMLVideoElement>(null)
  const { capture } = live
  const video = capture.stream.getVideoTracks().length > 0

  // The meter reads the level every frame without re-rendering.
  useEffect(() => {
    let raf = 0
    const draw = () => {
      meter.current?.style.setProperty('--level', String(Math.min(1, Math.sqrt(capture.level) * 1.2)))
      capture.level *= 0.94
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [capture])
  useEffect(() => {
    if (preview.current && video) preview.current.srcObject = capture.stream
  }, [capture, video])

  const behind = live.heard - live.done
  let status: string
  if (live.stopping) status = behind > 1 ? `Finishing the last ${formatClock(behind)}…` : 'Saving the recording…'
  else if (live.loading === 'starting') status = 'Starting…'
  else if (live.loading) status = `Loading the model, ${Math.round((live.loading.loaded / Math.max(1, live.loading.total)) * 100)}%. Recording meanwhile`
  else if (behind > BEHIND) status = `Transcribing, ${formatClock(behind)} behind. It catches up in pauses`
  else status = 'Listening. Text appears after each phrase'

  return (
    <div className={`live-panel${video ? ' has-video' : ''}`}>
      {video ? (
        <video ref={preview} className="live-preview" muted autoPlay playsInline />
      ) : (
        <span className="live-icon">{live.source === 'mic' ? <Mic /> : <MonitorUp />}</span>
      )}
      <div className="live-info">
        <div className="live-top">
          <span className="live-dot" aria-hidden />
          <span className="live-time tnum" aria-label="Recording time">
            {formatClock(live.heard)}
          </span>
          <span className="live-meter" ref={meter} aria-hidden>
            <i />
          </span>
        </div>
        <p className="live-status small muted" role="status">
          {status}
        </p>
      </div>
      <div className="live-actions">
        <button className="primary" onClick={onStop} disabled={live.stopping}>
          {live.stopping ? <span className="spinner" /> : <Square />} Stop
        </button>
        <button className="ghost icon" onClick={onDiscard} disabled={live.stopping} title="Stop and throw the recording away" aria-label="Discard the recording">
          <Trash2 />
        </button>
      </div>
    </div>
  )
}
