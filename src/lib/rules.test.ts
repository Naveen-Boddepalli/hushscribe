import { describe, expect, it } from 'vitest'
import { checkSegment, fixSegments, wrapLines } from './rules'
import { DEFAULT_RULES, type Segment, type Word } from './types'

const R = DEFAULT_RULES

describe('wrapLines', () => {
  it('leaves short text on one line', () => {
    expect(wrapLines('Hello there', 42, 2)).toEqual(['Hello there'])
  })
  it('balances two lines and prefers punctuation', () => {
    const lines = wrapLines('You uploaded a recording to a server, waited, and hoped the company', 42, 2)
    expect(lines).toHaveLength(2)
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(42)
    expect(lines[0].endsWith(',')).toBe(true)
  })
  it('overflows past maxLines when the text cannot fit', () => {
    expect(wrapLines('a '.repeat(60).trim(), 20, 2).length).toBeGreaterThan(2)
  })
})

describe('checkSegment', () => {
  it('flags each rule it breaks', () => {
    const kinds = (s: Segment) => checkSegment(s, R).map((i) => i.kind)
    expect(kinds({ id: 'a', start: 0, end: 2, text: 'Fine line.' })).toEqual([])
    expect(kinds({ id: 'a', start: 0, end: 0.5, text: 'Hi' })).toEqual(['short'])
    expect(kinds({ id: 'a', start: 0, end: 9, text: 'Slow line' })).toEqual(['long'])
    expect(kinds({ id: 'a', start: 0, end: 1.2, text: 'This line is far too quick to read' })).toEqual(['fast'])
    expect(kinds({ id: 'a', start: 0, end: 6, text: 'word '.repeat(20).trim() })).toEqual(['lines'])
  })
})

describe('fixSegments', () => {
  it('splits an overlong line at word timings', () => {
    const words: Word[] = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen'
      .split(' ')
      .map((t, i) => ({ text: ` ${t}`, start: i * 0.4, end: i * 0.4 + 0.35 }))
    const seg: Segment = { id: 'x', start: 0, end: 6.75, text: words.map((w) => w.text).join('').trim(), words }
    const out = fixSegments([seg], { ...R, maxCharsPerLine: 30 })
    expect(out.length).toBeGreaterThan(1)
    expect(out[0].id).toBe('x')
    for (const s of out) expect(checkSegment(s, { ...R, maxCharsPerLine: 30 }).filter((i) => i.kind === 'lines')).toEqual([])
  })

  it('extends short lines into silence without overlapping', () => {
    const segs: Segment[] = [
      { id: 'a', start: 0, end: 0.4, text: 'Hi.' },
      { id: 'b', start: 0.8, end: 1.0, text: 'Yes.' },
      { id: 'c', start: 5, end: 7, text: 'Later on.' },
    ]
    const out = fixSegments(segs, R)
    expect(out[0].end).toBe(0.8)
    expect(out[1].start).toBe(0.8)
    expect(out[1].end).toBeCloseTo(1.8)
    expect(out[2]).toBe(segs[2])
  })

  it('returns the same array when nothing needs fixing', () => {
    const segs: Segment[] = [{ id: 'a', start: 0, end: 2, text: 'All good here.' }]
    expect(fixSegments(segs, R)).toBe(segs)
  })
})
