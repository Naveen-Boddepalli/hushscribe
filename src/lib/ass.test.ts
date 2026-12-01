import { describe, expect, it } from 'vitest'
import { assColor, assTime, toAss } from './ass'
import { DEFAULT_STYLE, PRESETS } from './captionStyle'
import type { Segment } from './types'

const seg: Segment = {
  id: 'a',
  start: 1,
  end: 3,
  text: 'Hello {big} world',
  words: [
    { text: ' Hello', start: 1.2, end: 1.6 },
    { text: ' {big}', start: 1.7, end: 2 },
    { text: ' world', start: 2.1, end: 2.6 },
  ],
}

describe('ASS export', () => {
  it('converts colours and times', () => {
    expect(assColor('#ff8000')).toBe('&H000080FF')
    expect(assColor('#000000', 0.5)).toBe('&H80000000')
    expect(assTime(3725.456)).toBe('1:02:05.46')
  })

  it('writes a style and one event per line without highlight', () => {
    const out = toAss([seg], DEFAULT_STYLE, 1080, 1920)
    expect(out).toContain('PlayResX: 1080')
    expect(out).toContain('Style: Default,Inter,70,&H00FFFFFF')
    const events = out.split('\n').filter((l) => l.startsWith('Dialogue:'))
    expect(events).toHaveLength(1)
    expect(events[0]).toContain('0:00:01.00,0:00:03.00')
    expect(events[0]).toContain('{\\an5\\pos(540,1536)}Hello (big) world')
  })

  it('writes one event per spoken word when highlighting', () => {
    const style = { ...DEFAULT_STYLE, highlight: 'color' as const, highlightColor: '#00ff00' }
    const events = toAss([seg], style).split('\n').filter((l) => l.startsWith('Dialogue:'))
    expect(events).toHaveLength(4) // lead-in before the first word, then 3 words
    expect(events[1]).toContain('0:00:01.20,0:00:01.70')
    expect(events[1]).toContain('{\\c&H00FF00&}Hello{\\r} (big) world')
    expect(events[3]).toContain('0:00:02.10,0:00:03.00')
  })

  it('uses an opaque box style for boxed presets', () => {
    const boxed = PRESETS.find((p) => p.name === 'Boxed')!.style
    expect(toAss([seg], boxed)).toMatch(/Style: Default,Inter,\d+,[^,]+,[^,]+,&H47000000,[^,]+,-1,0,0,0,100,100,0,0,3,/)
  })
})
