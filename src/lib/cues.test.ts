import { describe, expect, it } from 'vitest'
import { activeWord, buildCues, cueAt } from './cues'
import type { Segment, Word } from './types'

const w = (text: string, start: number, end: number): Word => ({ text, start, end })
const seg: Segment = {
  id: 'a',
  start: 0,
  end: 3,
  text: 'one two, three four five',
  words: [w(' one', 0, 0.4), w(' two,', 0.5, 0.9), w(' three', 1.2, 1.6), w(' four', 1.7, 2), w(' five', 2.1, 2.6)],
}

describe('buildCues', () => {
  it('keeps whole lines with 0 words per caption', () => {
    const c = buildCues([seg], 0)
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ start: 0, end: 3 })
    expect(c[0].words).toHaveLength(5)
  })

  it('groups words, ending early at punctuation, with no gaps between groups', () => {
    const c = buildCues([seg], 3)
    expect(c.map((x) => x.words.map((y) => y.text.trim()).join(' '))).toEqual(['one two,', 'three four five'])
    expect(c[0].end).toBe(1.2)
    expect(c[1]).toMatchObject({ start: 1.2, end: 3 })
  })

  it('makes one-word captions', () => {
    expect(buildCues([seg], 1)).toHaveLength(5)
  })

  it('times lines without word timings by length', () => {
    const c = buildCues([{ id: 'b', start: 10, end: 12, text: 'aa bb' }], 1)
    expect(c).toHaveLength(2)
    expect(c[0].start).toBe(10)
    expect(c[0].end).toBeCloseTo(11, 1)
    expect(c[1].end).toBe(12)
  })

  it('skips empty lines', () => {
    expect(buildCues([{ id: 'c', start: 0, end: 1, text: ' ' }], 0)).toEqual([])
  })
})

describe('cueAt / activeWord', () => {
  const cues = buildCues([seg], 3)
  it('finds the cue on screen', () => {
    expect(cueAt(cues, 0.2)).toBe(cues[0])
    expect(cueAt(cues, 1.2)).toBe(cues[1])
    expect(cueAt(cues, 3.5)).toBeNull()
  })
  it('keeps a word lit until the next one starts', () => {
    expect(activeWord(cues[0], 0.45)).toBe(0)
    expect(activeWord(cues[0], 0.5)).toBe(1)
    expect(activeWord(cues[1], 1.0)).toBe(-1)
  })
})
