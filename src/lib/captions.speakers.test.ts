import { describe, expect, it } from 'vitest'
import { toAss } from './ass'
import { DEFAULT_STYLE } from './captionStyle'
import { layoutCaption } from './captions'
import { buildCues, captionColor } from './cues'
import { SPEAKER_COLORS } from './speakers'
import type { Segment, Speaker } from './types'

const speakers: Speaker[] = [
  { id: 'S1', name: 'Ana' },
  { id: 'S2', name: 'Raj, host' },
]
const line = (id: string, start: number, text: string, speaker?: string): Segment => ({
  id,
  start,
  end: start + 1,
  text,
  speaker,
  words: text.split(' ').map((w, i, all) => ({ text: ` ${w}`, start: start + i / all.length, end: start + (i + 1) / all.length })),
})
const lines = [line('a', 0, 'Hi there', 'S1'), line('b', 1, 'How are you', 'S1'), line('c', 2, 'Good thanks', 'S2')]

describe('speakers in captions', () => {
  it('leaves cues alone unless asked', () => {
    const cues = buildCues(lines, 0, { speakers })
    expect(cues.every((c) => !c.color && !c.label)).toBe(true)
    expect(cues.map((c) => c.speaker)).toEqual(['S1', 'S1', 'S2'])
  })

  it('colours every caption and names the first line of each turn', () => {
    const cues = buildCues(lines, 2, { speakers, colors: true, names: true })
    expect(cues.map((c) => c.label ?? '')).toEqual(['Ana', '', '', 'Raj, host'])
    expect(cues[0].color).toBe(captionColor(SPEAKER_COLORS[0]))
    expect(cues.at(-1)!.color).toBe(captionColor(SPEAKER_COLORS[1]))
  })

  it('lightens speaker colours for video', () => {
    expect(captionColor('#000000')).toBe('#595959')
    expect(captionColor('#ffffff')).toBe('#ffffff')
  })

  it('makes room for the name above the lines', () => {
    const ctx = { font: '', measureText: (t: string) => ({ width: t.length * 10 }) } as unknown as CanvasRenderingContext2D
    const [first] = buildCues(lines, 0, { speakers, names: true })
    const style = { ...DEFAULT_STYLE, x: 0.5, y: 0.5 }
    const withName = layoutCaption(ctx, first, style, 1000, 1000)
    const without = layoutCaption(ctx, { ...first, label: undefined }, style, 1000, 1000)
    expect(withName.label?.text).toBe('Ana')
    expect(withName.label!.y).toBeLessThan(withName.lines[0].y)
    expect(withName.bounds.h).toBeGreaterThan(without.bounds.h)
  })

  it('writes speaker colours, names and the actor field to ASS', () => {
    const style = { ...DEFAULT_STYLE, highlight: 'color' as const, speakerColors: true, speakerNames: true }
    const ass = toAss(lines, style, 1920, 1080, speakers)
    const events = ass.split('\n').filter((l) => l.startsWith('Dialogue:'))
    expect(events[0]).toContain(',Default,Ana,')
    expect(events.at(-1)).toContain(',Default,Raj  host,')
    // Ana's colour (lightened #3a7bd5 → #7fa9e4) as &HBBGGRR, restored after the highlighted word.
    expect(events[0]).toContain('{\\c&HE4A97F&}')
    expect(events[0]).toContain('{\\r\\c&HE4A97F&}')
    expect(events[0]).toMatch(/\{\\fs\d+\}Ana\\N/)
    expect(events.filter((e) => e.includes('Ana\\N'))).toHaveLength(2) // both words of the first line only
  })
})
