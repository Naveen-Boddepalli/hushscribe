import { AudioWaveform, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { moveBy, setTimes, snapPoints, snapTo } from '../lib/edit'
import { formatClock } from '../lib/export'
import { peakBetween } from '../lib/peaks'
import { useResolvedTheme } from '../lib/theme'
import type { Cut } from '../lib/cuts'
import type { Segment } from '../lib/types'

interface Props {
  duration: number
  peaks?: Uint8Array
  segments: Segment[]
  currentTime: number
  activeId: string | null
  issueIds: Set<string>
  follow: boolean
  onSeek: (t: number) => void
  onRetime: (id: string, start: number, end: number) => void
  /** Speaker colour of a line, if any. */
  colorOf?: (s: Segment) => string | undefined
  /** Parts left out of the edited version, shaded. */
  cuts?: Cut[]
}

type Mode = 'start' | 'end' | 'move'
interface Drag {
  id: string
  mode: Mode
  x0: number
  start: number
  end: number
  moved: boolean
}

const WAVE_H = 64
const LANE_H = 46
const MIN_ZOOM = 0.2
const MAX_ZOOM = 400
/** Edges snap to a word boundary or a neighbour within this many pixels (hold Alt to turn it off). */
const SNAP_PX = 8
/** Keyboard nudge step, in seconds. */
const NUDGE = 0.1
const TICKS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]

/**
 * Waveform with the subtitle lines laid out on it. Drag a line's edges to
 * retime it, drag its middle to move it, click anywhere to seek.
 * Ctrl/⌘ + scroll zooms around the pointer.
 */
export function Timeline({ duration, peaks, segments, currentTime, activeId, issueIds, follow, onSeek, onRetime, colorOf, cuts }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(60)
  const [view, setView] = useState({ left: 0, width: 0 })
  const [drag, setDrag] = useState<Drag | null>(null)
  const zoomRef = useRef(zoom)
  const anchor = useRef<{ t: number; x: number } | null>(null)
  const theme = useResolvedTheme()

  const total = Math.max(1, duration)
  const width = Math.ceil(total * zoom)

  // Track the visible window.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => setView({ left: el.scrollLeft, width: el.clientWidth })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])

  // Keep the time under the pointer fixed while zooming.
  useLayoutEffect(() => {
    zoomRef.current = zoom
    const el = scrollRef.current
    if (el && anchor.current) {
      el.scrollLeft = anchor.current.t * zoom - anchor.current.x
      anchor.current = null
    }
  }, [zoom])

  const zoomTo = useCallback((z: number, x?: number) => {
    const el = scrollRef.current
    if (!el) return
    const px = x ?? el.clientWidth / 2
    anchor.current = { t: (el.scrollLeft + px) / zoomRef.current, x: px }
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)))
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.002), e.clientX - el.getBoundingClientRect().left)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomTo])

  // Follow the playhead.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !follow || drag) return
    const x = currentTime * zoom
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - el.clientWidth * 0.2
  }, [currentTime, zoom, follow, drag])

  // Draw the visible part of the waveform and the time ruler.
  useEffect(() => {
    const c = canvasRef.current
    if (!c || !view.width) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(view.width * dpr)
    c.height = Math.round(WAVE_H * dpr)
    const ctx = c.getContext('2d')!
    ctx.scale(dpr, dpr)
    const css = getComputedStyle(c)
    const wave = css.getPropertyValue('--wave').trim() || '#888'
    const wave2 = css.getPropertyValue('--wave-2').trim() || wave
    const muted = css.getPropertyValue('--text-3').trim() || '#888'
    ctx.clearRect(0, 0, view.width, WAVE_H)

    const top = 16
    const mid = top + (WAVE_H - top) / 2
    const amp = (WAVE_H - top) / 2 - 2
    // Brighter at the centre line, fading towards the peaks.
    const grad = ctx.createLinearGradient(0, top, 0, WAVE_H)
    grad.addColorStop(0, wave)
    grad.addColorStop(0.5, wave2)
    grad.addColorStop(1, wave)
    ctx.fillStyle = grad
    if (peaks) {
      for (let x = 0; x < view.width; x++) {
        const t0 = (view.left + x) / zoom
        if (t0 > total) break
        // Square root lifts quiet speech so it's visible next to loud parts.
        const h = Math.max(0.5, Math.sqrt(peakBetween(peaks, t0, t0 + 1 / zoom)) * amp)
        ctx.fillRect(x, mid - h, 1, h * 2)
      }
    } else {
      ctx.fillRect(0, mid, Math.min(view.width, width - view.left), 1)
    }

    const step = TICKS.find((s) => s * zoom >= 70) ?? 3600
    ctx.fillStyle = muted
    ctx.font = '500 10px "Inter Variable", system-ui, sans-serif'
    ctx.textBaseline = 'top'
    for (let t = Math.floor(view.left / zoom / step) * step; t * zoom < view.left + view.width; t += step) {
      const x = Math.round(t * zoom - view.left) + 0.5
      ctx.fillRect(x, 0, 1, 5)
      ctx.fillText(step < 1 ? t.toFixed(1) : formatClock(t), x + 3, 2)
    }
  }, [peaks, view, zoom, total, width, theme])

  const timeAt = (clientX: number) => {
    const el = scrollRef.current!
    return Math.min(total, Math.max(0, (clientX - el.getBoundingClientRect().left + el.scrollLeft) / zoom))
  }

  // Preview a drag with the same clamping the real edit will use.
  const preview = (d: Drag, clientX: number, free: boolean): Drag => {
    const s = segments.find((x) => x.id === d.id)
    if (!s) return d
    const dt = (clientX - d.x0) / zoom
    const snap = (t: number) => (free ? t : snapTo(t, snapPoints(segments, d.id), SNAP_PX / zoom))
    const res =
      d.mode === 'move'
        ? moveBy(segments, d.id, dt, duration)
        : setTimes(segments, d.id, d.mode === 'start' ? snap(s.start + dt) : s.start, d.mode === 'end' ? snap(s.end + dt) : s.end, duration)
    const n = res.find((x) => x.id === d.id)!
    return { ...d, start: n.start, end: n.end, moved: d.moved || Math.abs(clientX - d.x0) > 2 }
  }

  const from = view.left / zoom - 2
  const to = (view.left + view.width) / zoom + 2
  const visible = segments.filter((s) => s.end >= from && s.start <= to)

  return (
    <div className="timeline">
      <div className="tl-bar">
        <span className="tl-name">
          <AudioWaveform /> Timeline
        </span>
        <button className="ghost icon sm" onClick={() => zoomTo(zoom / 1.5)} data-tip="Zoom out" aria-label="Zoom out">
          <ZoomOut />
        </button>
        <button className="ghost icon sm" onClick={() => zoomTo(zoom * 1.5)} data-tip="Zoom in" aria-label="Zoom in">
          <ZoomIn />
        </button>
        <button className="ghost sm" onClick={() => view.width && zoomTo(view.width / total, 0)} data-tip="Show the whole file">
          <Maximize2 /> Fit
        </button>
        <span className="tl-help">Drag edges to retime (they snap to words; Alt for free) · drag a line to move it · ⌘/Ctrl + scroll to zoom · click a line, then ←/→ moves it, Alt+←/→ its start, Shift+←/→ its end</span>
      </div>
      <div
        className="tl-scroll"
        ref={scrollRef}
        onPointerDown={(e) => {
          if (e.button === 0) onSeek(timeAt(e.clientX))
        }}
      >
        <div className="tl-inner" style={{ width }}>
          <canvas ref={canvasRef} className="tl-wave" style={{ width: view.width, height: WAVE_H }} />
          <div className="tl-lane" style={{ height: LANE_H }}>
            {visible.map((s) => {
              const d = drag?.id === s.id ? drag : null
              const start = d ? d.start : s.start
              const end = d ? d.end : s.end
              const color = colorOf?.(s)
              const cls = `tl-seg${s.id === activeId ? ' active' : ''}${issueIds.has(s.id) ? ' issue' : ''}${d ? ' dragging' : ''}${color ? ' has-spk' : ''}`
              const down = (mode: Mode) => (e: React.PointerEvent) => {
                if (e.button !== 0) return
                e.stopPropagation()
                e.currentTarget.setPointerCapture(e.pointerId)
                setDrag({ id: s.id, mode, x0: e.clientX, start: s.start, end: s.end, moved: false })
              }
              return (
                <div
                  key={s.id}
                  className={cls}
                  style={{ left: start * zoom, width: Math.max(2, (end - start) * zoom), ...(color ? { '--spk': color } : null) } as React.CSSProperties}
                  title={`${formatClock(start)}–${formatClock(end)} · ${s.text}`}
                  onPointerDown={down('move')}
                  tabIndex={0}
                  aria-label={`${formatClock(start)} to ${formatClock(end)}: ${s.text}`}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                    e.preventDefault()
                    const dt = e.key === 'ArrowLeft' ? -NUDGE : NUDGE
                    const res = e.altKey
                      ? setTimes(segments, s.id, s.start + dt, s.end, duration)
                      : e.shiftKey
                        ? setTimes(segments, s.id, s.start, s.end + dt, duration)
                        : moveBy(segments, s.id, dt, duration)
                    const n = res.find((x) => x.id === s.id)
                    if (n && (n.start !== s.start || n.end !== s.end)) onRetime(s.id, n.start, n.end)
                  }}
                  onPointerMove={(e) => drag?.id === s.id && setDrag(preview(drag, e.clientX, e.altKey))}
                  onPointerUp={() => {
                    if (!drag || drag.id !== s.id) return
                    if (drag.moved) onRetime(s.id, drag.start, drag.end)
                    else onSeek(s.start)
                    setDrag(null)
                  }}
                  onPointerCancel={() => setDrag(null)}
                >
                  <span className="tl-handle left" onPointerDown={down('start')} />
                  <span className="tl-label">{s.text}</span>
                  <span className="tl-handle right" onPointerDown={down('end')} />
                </div>
              )
            })}
          </div>
          {cuts?.map((c) => (
            <div key={c.start} className="tl-cut" style={{ left: c.start * zoom, width: Math.max(1, (c.end - c.start) * zoom) }} title={`Cut: ${formatClock(c.start)}–${formatClock(c.end)}`} />
          ))}
          <div className="tl-playhead" style={{ left: currentTime * zoom }} />
        </div>
      </div>
    </div>
  )
}
