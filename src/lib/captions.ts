import { fontCss, rgba, type CaptionStyle } from './captionStyle'
import { activeWord, type Cue } from './cues'
import type { Segment } from './types'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** How much the spoken word grows in the 'scale' highlight. */
const POP = 0.14

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface PlacedWord {
  text: string
  x: number
  width: number
}

interface Layout {
  px: number
  lineHeight: number
  /** Speaker name above the lines, when the cue has one. */
  label: { text: string; x: number; y: number; px: number } | null
  lines: { y: number; left: number; width: number; words: PlacedWord[] }[]
  bounds: Rect
}

/** Words placed into centred lines, inside the frame. */
export function layoutCaption(ctx: Ctx, cue: Cue, style: CaptionStyle, width: number, height: number): Layout {
  const px = Math.max(4, (style.size / 100) * Math.min(width, height))
  ctx.font = fontCss(style, px)
  const space = ctx.measureText(' ').width
  const items = cue.words.map((w, i) => {
    const text = style.uppercase ? w.text.trim().toUpperCase() : w.text.trim()
    const width = ctx.measureText(text).width
    // Room for the active word to grow without running into its neighbours.
    return { text, width, slot: width * (style.highlight === 'scale' ? 1 + POP : 1), gap: i > 0 && /^\s/.test(w.text) ? space : 0 }
  })
  const maxW = style.maxWidth * width
  const runWidth = (a: number, b: number) => {
    let x = 0
    for (let i = a; i < b; i++) x += items[i].slot + (i > a ? items[i].gap : 0)
    return x
  }

  // Greedy fill, then balance two-line captions so they don't end in a stub.
  const breaks: number[] = [0]
  for (let i = 1; i < items.length; i++) if (runWidth(breaks[breaks.length - 1], i + 1) > maxW) breaks.push(i)
  if (breaks.length === 2) {
    let best = breaks[1]
    let bestW = Math.max(runWidth(0, best), runWidth(best, items.length))
    for (let i = 1; i < items.length; i++) {
      const w = Math.max(runWidth(0, i), runWidth(i, items.length))
      if (w < bestW - 0.5) {
        best = i
        bestW = w
      }
    }
    breaks[1] = best
  }

  const lineHeight = px * 1.22
  const margin = Math.min(width, height) * 0.04
  const labelPx = px * 0.55
  const labelH = cue.label ? labelPx * 1.5 : 0
  const blockH = labelH + breaks.length * lineHeight
  const blockTop = clamp(style.y * height - blockH / 2, margin, height - margin - blockH)
  const top = blockTop + labelH
  const lines = breaks.map((from, li) => {
    const to = li + 1 < breaks.length ? breaks[li + 1] : items.length
    const lw = runWidth(from, to)
    const left = clamp(style.x * width - lw / 2, margin, width - margin - lw)
    const words: PlacedWord[] = []
    let x = left
    for (let i = from; i < to; i++) {
      if (i > from) x += items[i].gap
      words.push({ text: items[i].text, x: x + (items[i].slot - items[i].width) / 2, width: items[i].width })
      x += items[i].slot
    }
    return { y: top + li * lineHeight + lineHeight / 2, left, width: lw, words }
  })
  const pad = style.box ? px * 0.35 : px * 0.15
  const minLeft = Math.min(...lines.map((l) => l.left))
  const maxRight = Math.max(...lines.map((l) => l.left + l.width))
  const label = cue.label ? { text: style.uppercase ? cue.label.toUpperCase() : cue.label, x: (minLeft + maxRight) / 2, y: blockTop + labelH * 0.45, px: labelPx } : null
  return { px, lineHeight, label, lines, bounds: { x: minLeft - pad, y: blockTop, w: maxRight - minLeft + pad * 2, h: blockH } }
}

/**
 * Draw one caption onto a frame. This is the single renderer shared by the
 * live preview and the MP4 export, so the burned-in result matches the
 * preview. Returns where the caption landed (for dragging it), or null.
 */
export function drawCaption(ctx: Ctx, cue: Cue | null, t: number, style: CaptionStyle, width: number, height: number): Rect | null {
  if (!cue?.words.length) return null
  ctx.save()
  const { px, lineHeight, label, lines, bounds } = layoutCaption(ctx, cue, style, width, height)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2

  if (style.box) {
    ctx.fillStyle = rgba(style.boxColor, style.boxOpacity)
    const pad = px * 0.35
    for (const l of lines) roundRect(ctx, l.left - pad, l.y - lineHeight / 2, l.width + pad * 2, lineHeight, px * 0.22)
  }

  const active = style.highlight === 'none' ? -1 : activeWord(cue, t)
  // Ease the scale-up over 0.1 s; computed from t so export frames match.
  const since = active >= 0 ? t - cue.words[active].start : 0
  const pop = 1 + POP * easeOut(Math.min(1, Math.max(0, since / 0.1)))
  let n = 0
  const outline = (style.outline / 100) * px
  const shadow = (style.shadow / 100) * px
  const textColor = cue.color ?? style.color

  if (label) {
    // Small name tag in the caption's own font, over a box when the style uses boxes.
    ctx.save()
    ctx.font = fontCss(style, label.px)
    ctx.textAlign = 'center'
    if (style.box) {
      const w = ctx.measureText(label.text).width + label.px * 0.8
      ctx.fillStyle = rgba(style.boxColor, style.boxOpacity)
      roundRect(ctx, label.x - w / 2, label.y - label.px * 0.7, w, label.px * 1.4, label.px * 0.3)
    }
    if (outline > 0) {
      ctx.lineWidth = (style.outline / 100) * label.px
      ctx.strokeStyle = style.outlineColor
      ctx.strokeText(label.text, label.x, label.y)
    }
    ctx.fillStyle = textColor
    ctx.fillText(label.text, label.x, label.y)
    ctx.restore()
  }

  for (const l of lines) {
    for (const w of l.words) {
      const isActive = n++ === active
      ctx.save()
      if (isActive && style.highlight === 'scale') {
        const cx = w.x + w.width / 2
        ctx.translate(cx, l.y)
        ctx.scale(pop, pop)
        ctx.translate(-cx, -l.y)
      }
      if (isActive && style.highlight === 'box') {
        ctx.fillStyle = style.highlightColor
        const padX = px * 0.14
        roundRect(ctx, w.x - padX, l.y - px * 0.6, w.width + padX * 2, px * 1.2, px * 0.2)
      }
      if (shadow > 0) {
        ctx.shadowColor = rgba(style.shadowColor, 0.85)
        ctx.shadowBlur = shadow
        ctx.shadowOffsetY = shadow * 0.25
      }
      if (outline > 0) {
        ctx.lineWidth = outline
        ctx.strokeStyle = style.outlineColor
        ctx.strokeText(w.text, w.x, l.y)
        ctx.shadowColor = 'transparent'
      }
      ctx.fillStyle = isActive && (style.highlight === 'color' || style.highlight === 'scale') ? style.highlightColor : textColor
      ctx.fillText(w.text, w.x, l.y)
      ctx.restore()
    }
  }
  ctx.restore()
  return bounds
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2))
  ctx.fill()
}

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))
const easeOut = (x: number) => 1 - (1 - x) * (1 - x)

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
