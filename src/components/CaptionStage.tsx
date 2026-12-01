import { Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Range } from '../ui/Range'
import { type CaptionSettings } from '../lib/captionStyle'
import { drawCaption, type Rect } from '../lib/captions'
import { buildCues, cueAt, type Cue } from '../lib/cues'
import { formatClock } from '../lib/export'
import { loadFont } from '../lib/fonts'
import { drawFrame, frameGeometry } from '../lib/frame'
import type { Segment, Speaker } from '../lib/types'

interface Props {
  mediaRef: RefObject<(HTMLVideoElement & HTMLAudioElement) | null>
  src: string
  segments: Segment[]
  speakers?: Speaker[]
  /** Length from the decoded audio, for files whose container has no duration (browser-recorded WebM). */
  knownDuration?: number
  settings: CaptionSettings
  onTime: (t: number) => void
  onMove: (x: number, y: number) => void
}

const RATES = [1, 1.25, 1.5, 2, 0.75]

type VideoWithFrames = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number
  cancelVideoFrameCallback?: (id: number) => void
}

/** The cue nearest to t, for showing the style while paused between captions. */
function nearestCue(cues: Cue[], t: number): Cue | null {
  let best: Cue | null = null
  let dist = Infinity
  for (const c of cues) {
    const d = t < c.start ? c.start - t : t - c.end
    if (d < dist) {
      dist = d
      best = c
    }
  }
  return best
}

/**
 * The video as it will be exported: framed to the chosen shape, with the
 * captions drawn by the same renderer as the MP4 export. Drag the caption
 * to move it; click elsewhere to play or pause.
 */
export function CaptionStage({ mediaRef, src, segments, speakers, knownDuration, settings, onTime, onMove }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [dims, setDims] = useState({ w: 16, h: 9 })
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [fontTick, setFontTick] = useState(0)
  const bounds = useRef<Rect | null>(null)
  const drag = useRef<{ dx: number; dy: number; x: number; y: number } | null>(null)
  const redraw = useRef<() => void>(() => {})

  const { style, framing } = settings
  const cues = useMemo(
    () => buildCues(segments, style.wordsPerCaption, { speakers, colors: style.speakerColors, names: style.speakerNames }),
    [segments, speakers, style.wordsPerCaption, style.speakerColors, style.speakerNames],
  )
  const g = useMemo(() => frameGeometry(dims.w, dims.h, framing), [dims, framing])

  // Redraw once the caption font has arrived (canvas won't wait for it).
  const allText = useMemo(() => segments.map((s) => s.text).join(''), [segments])
  useEffect(() => {
    let live = true
    void loadFont(style, allText).then(() => live && setFontTick((n) => n + 1))
    return () => {
      live = false
    }
  }, [style, allText])

  useEffect(() => {
    const v = mediaRef.current as VideoWithFrames | null
    const c = canvasRef.current
    if (!v || !c) return
    const ctx = c.getContext('2d')!

    const draw = (t = v.currentTime) => {
      const cssW = c.clientWidth
      if (!cssW) return
      const dpr = window.devicePixelRatio || 1
      const W = Math.round(cssW * dpr)
      const H = Math.round((cssW * g.height * dpr) / g.width)
      if (c.width !== W || c.height !== H) {
        c.width = W
        c.height = H
      }
      ctx.clearRect(0, 0, W, H)
      if (v.readyState >= 2) drawFrame(ctx, (x, ...r) => x.drawImage(v, ...r), g, W / g.width)
      const d = drag.current
      const s = d ? { ...style, x: d.x, y: d.y } : style
      let cue = cueAt(cues, t)
      if (!cue && v.paused) {
        cue = nearestCue(cues, t)
        ctx.globalAlpha = 0.5
      }
      bounds.current = drawCaption(ctx, cue, t, s, W, H)
      ctx.globalAlpha = 1
      if (d && bounds.current) {
        ctx.save()
        ctx.setLineDash([6 * dpr, 4 * dpr])
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'
        ctx.lineWidth = dpr
        const b = bounds.current
        ctx.strokeRect(b.x, b.y, b.w, b.h)
        ctx.restore()
      }
    }
    redraw.current = () => draw()

    let frameId = 0
    let rafId = 0
    const onFrame = (_: number, meta: { mediaTime: number }) => {
      draw(meta.mediaTime)
      frameId = v.requestVideoFrameCallback!(onFrame)
    }
    const onRaf = () => {
      draw()
      rafId = requestAnimationFrame(onRaf)
    }
    const start = () => {
      stop()
      if (v.requestVideoFrameCallback) frameId = v.requestVideoFrameCallback(onFrame)
      // Animation frames too, so the word highlight eases smoothly between video frames.
      rafId = requestAnimationFrame(onRaf)
    }
    const stop = () => {
      if (frameId) v.cancelVideoFrameCallback?.(frameId)
      cancelAnimationFrame(rafId)
      frameId = rafId = 0
    }
    const onPlay = () => (setPlaying(true), start())
    const onPause = () => (setPlaying(false), stop(), draw())
    const onMeta = () => {
      // Keep the same object when nothing changed: a new one would rebuild the
      // frame geometry, re-run this effect and call onMeta again, forever.
      const w = v.videoWidth
      const h = v.videoHeight
      if (w) setDims((d) => (d.w === w && d.h === h ? d : { w, h }))
      setDuration(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : (knownDuration ?? 0))
    }
    const onTimeUpdate = () => {
      setTime(v.currentTime)
      if (v.paused) draw()
    }
    const onSeeked = () => draw()
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('loadeddata', onSeeked)
    v.addEventListener('seeked', onSeeked)
    v.addEventListener('timeupdate', onTimeUpdate)
    const ro = new ResizeObserver(() => draw())
    ro.observe(c)
    onMeta()
    if (!v.paused) start()
    draw()
    return () => {
      stop()
      ro.disconnect()
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('loadeddata', onSeeked)
      v.removeEventListener('seeked', onSeeked)
      v.removeEventListener('timeupdate', onTimeUpdate)
    }
  }, [mediaRef, g, cues, style, fontTick, knownDuration])

  const toggle = () => {
    const v = mediaRef.current
    if (!v) return
    if (v.paused) void v.play()
    else v.pause()
  }

  const point = (e: React.PointerEvent) => {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }
  }
  const inside = (p: { x: number; y: number }) => {
    const b = bounds.current
    return !!b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
  }

  return (
    <div className="stage-wrap">
      <div className="stage" style={{ "--ar": g.width / g.height } as React.CSSProperties}>
        <canvas
          ref={canvasRef}
          aria-label="Video with caption preview"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            const p = point(e)
            if (!inside(p)) return toggle()
            const c = canvasRef.current!
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { dx: p.x - style.x * c.width, dy: p.y - style.y * c.height, x: style.x, y: style.y }
            redraw.current()
          }}
          onPointerMove={(e) => {
            const c = canvasRef.current!
            const p = point(e)
            const d = drag.current
            if (!d) {
              c.style.cursor = inside(p) ? 'move' : 'pointer'
              return
            }
            d.x = Math.min(1, Math.max(0, (p.x - d.dx) / c.width))
            d.y = Math.min(1, Math.max(0, (p.y - d.dy) / c.height))
            redraw.current()
          }}
          onPointerUp={() => {
            const d = drag.current
            if (!d) return
            drag.current = null
            if (d.x !== style.x || d.y !== style.y) onMove(d.x, d.y)
            else redraw.current()
          }}
          onPointerCancel={() => {
            drag.current = null
            redraw.current()
          }}
        />
        <video
          ref={mediaRef}
          src={src}
          playsInline
          muted={muted}
          className="stage-video"
          onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
        />
      </div>
      <div className="stage-controls">
        <button className="primary play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title="Play / pause (click the video too)">
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="stage-time">
          {formatClock(time)} / {formatClock(duration)}
        </span>
        <Range
          className="stage-seek"
          min={0}
          max={duration || 0}
          step={0.01}
          value={Math.min(time, duration || 0)}
          aria-label="Seek"
          onChange={(e) => {
            const v = mediaRef.current
            if (v) v.currentTime = Number(e.target.value)
            setTime(Number(e.target.value))
          }}
        />
        <button
          className="ghost sm speed"
          data-tip="Playback speed"
          onClick={() => {
            const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]
            setRate(next)
            if (mediaRef.current) mediaRef.current.playbackRate = next
          }}
        >
          {rate}×
        </button>
        <button className="ghost icon sm" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} data-tip={muted ? 'Unmute' : 'Mute'}>
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
      </div>
    </div>
  )
}
