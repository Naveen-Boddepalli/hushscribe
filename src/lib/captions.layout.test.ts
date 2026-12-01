import { describe, expect, it } from 'vitest'
import { DEFAULT_STYLE } from './captionStyle'
import { layoutCaption } from './captions'
import type { Cue } from './cues'

// 10 px per character stands in for a real font.
const ctx = { font: '', measureText: (t: string) => ({ width: t.length * 10 }) } as unknown as CanvasRenderingContext2D
const cue = (text: string): Cue => ({ start: 0, end: 1, words: text.split(' ').map((t, i) => ({ text: i ? ` ${t}` : t, start: i, end: i + 1 })) })

describe('layoutCaption', () => {
  it('centres one line at the style position', () => {
    const l = layoutCaption(ctx, cue('hello world'), { ...DEFAULT_STYLE, x: 0.5, y: 0.5 }, 1000, 1000)
    expect(l.lines).toHaveLength(1)
    expect(l.lines[0].width).toBe(110)
    expect(l.lines[0].left).toBe(445)
    expect(l.lines[0].y).toBeCloseTo(500)
  })

  it('balances two lines', () => {
    const style = { ...DEFAULT_STYLE, maxWidth: 0.15 }
    const l = layoutCaption(ctx, cue('aaaa bbbb cccc dddd'), style, 1000, 1000)
    expect(l.lines.map((x) => x.words.map((w) => w.text).join(' '))).toEqual(['aaaa bbbb', 'cccc dddd'])
  })

  it('keeps the caption inside the frame', () => {
    const l = layoutCaption(ctx, cue('hello world'), { ...DEFAULT_STYLE, x: 1, y: 1 }, 1000, 1000)
    expect(l.bounds.x + l.bounds.w).toBeLessThanOrEqual(1000)
    expect(l.bounds.y + l.bounds.h).toBeLessThanOrEqual(1000)
  })

  it('uppercases when asked', () => {
    const l = layoutCaption(ctx, cue('hi there'), { ...DEFAULT_STYLE, uppercase: true }, 1000, 1000)
    expect(l.lines[0].words[0].text).toBe('HI')
  })
})
