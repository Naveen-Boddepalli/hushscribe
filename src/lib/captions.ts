import type { Segment } from './types'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * Draw one caption onto a video-sized canvas. This is the single renderer
 * shared by preview and export, so the burned-in result matches the preview.
 * Spike style: bold white text, black outline, lower third, wrapped to 84%.
 */
export function drawCaption(ctx: Ctx, text: string, width: number, height: number) {
  const t = text.trim()
  if (!t) return
  const size = Math.round(Math.min(width, height) * 0.075)
  ctx.save()
  ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const lines = wrap(ctx, t, width * 0.84)
  const lineHeight = size * 1.2
  const centerY = height * (height > width ? 0.7 : 0.82)
  const top = centerY - ((lines.length - 1) * lineHeight) / 2
  lines.forEach((line, i) => {
    const y = top + i * lineHeight
    ctx.lineWidth = size * 0.16
    ctx.strokeStyle = 'rgba(0,0,0,0.9)'
    ctx.strokeText(line, width / 2, y)
    ctx.fillStyle = '#fff'
    ctx.fillText(line, width / 2, y)
  })
  ctx.restore()
}

function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

/** Text of the segment on screen at time t (segments sorted by start). */
export function captionAt(segments: Segment[], t: number): string {
  let lo = 0
  let hi = segments.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const s = segments[mid]
    if (t < s.start) hi = mid - 1
    else if (t >= s.end) lo = mid + 1
    else return s.text
  }
  return ''
}
