import type { Framing } from './captionStyle'
import type { Rect } from './captions'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Draws a source rectangle of the video into a destination rectangle. */
export type DrawSource = (ctx: Ctx, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void

export interface FrameGeometry {
  /** Output size in pixels (even numbers, for H.264). */
  width: number
  height: number
  /** Part of the source picture to use. */
  src: Rect
  /** Where it goes in the output (smaller than the output when padding). */
  dst: Rect
  fit: Framing['fit']
}

const RATIOS: Record<Exclude<Framing['aspect'], 'original'>, number> = { '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9 }

/** v1 caps exports at 1080p (1080 on the short side, 1920 on the long side). */
export const MAX_SHORT = 1080
export const MAX_LONG = 1920

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/**
 * Work out the output frame for a source video: crop it to the new shape
 * (keeping the `focus` part), or fit it inside with bars or a blurred fill.
 * The output is scaled down to at most 1080p.
 */
export function frameGeometry(srcW: number, srcH: number, framing: Framing, cap = true): FrameGeometry {
  const srcA = srcW / srcH
  const a = framing.aspect === 'original' ? srcA : RATIOS[framing.aspect]
  const fit = framing.aspect === 'original' ? 'crop' : framing.fit
  let src: Rect = { x: 0, y: 0, w: srcW, h: srcH }
  let outW = srcW
  let outH = srcH
  if (Math.abs(srcA - a) > 1e-3) {
    if (fit === 'crop') {
      if (srcA > a) src = { x: (srcW - srcH * a) * framing.focus, y: 0, w: srcH * a, h: srcH }
      else src = { x: 0, y: (srcH - srcW / a) * framing.focus, w: srcW, h: srcW / a }
      outW = src.w
      outH = src.h
    } else if (srcA > a) outH = srcW / a
    else outW = srcH * a
  }
  const scale = cap ? Math.min(1, MAX_LONG / Math.max(outW, outH), MAX_SHORT / Math.min(outW, outH)) : 1
  const width = even(outW * scale)
  const height = even(outH * scale)
  // Fit the source rectangle inside the output, centred.
  const k = Math.min(width / src.w, height / src.h)
  const dw = fit === 'crop' ? width : src.w * k
  const dh = fit === 'crop' ? height : src.h * k
  return { width, height, src, dst: { x: (width - dw) / 2, y: (height - dh) / 2, w: dw, h: dh }, fit }
}

let small: OffscreenCanvas | null = null
let soft: OffscreenCanvas | null = null

function sized(c: OffscreenCanvas | null, w: number, h: number): OffscreenCanvas {
  if (!c) return new OffscreenCanvas(w, h)
  if (c.width !== w || c.height !== h) {
    c.width = w
    c.height = h
  }
  return c
}

/** Draw one video frame into an output-shaped canvas (already sized to `scale`). */
export function drawFrame(ctx: Ctx, draw: DrawSource, g: FrameGeometry, scale = 1) {
  const W = g.width * scale
  const H = g.height * scale
  const { src, dst } = g
  if (g.fit !== 'crop' && (dst.w < g.width - 1 || dst.h < g.height - 1)) {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H)
    if (g.fit === 'blur') {
      // Blurred fill, cheaply: shrink the frame to a thumbnail, blur that
      // small copy, then stretch it over the whole output.
      const sw = 48
      const sh = Math.max(2, Math.round((sw * H) / W))
      small = sized(small, sw, sh)
      soft = sized(soft, sw * 4, sh * 4)
      const k = Math.max(sw / src.w, sh / src.h)
      const cw = sw / k
      const ch = sh / k
      draw(small.getContext('2d')!, src.x + (src.w - cw) / 2, src.y + (src.h - ch) / 2, cw, ch, 0, 0, sw, sh)
      const s2 = soft.getContext('2d')!
      s2.filter = 'blur(6px)'
      s2.drawImage(small, -8, -8, soft.width + 16, soft.height + 16)
      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(soft, 0, 0, W, H)
      ctx.fillStyle = 'rgba(0,0,0,0.3)'
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
  }
  draw(ctx, src.x, src.y, src.w, src.h, dst.x * scale, dst.y * scale, dst.w * scale, dst.h * scale)
}
