import { describe, expect, it } from 'vitest'
import { findMatches, replaceAll, replaceAt, wordAt, wordOffsets } from './find'
import type { Segment } from './types'

const segs: Segment[] = [
  { id: 'a', start: 0, end: 2, text: 'Hushscribe is free. hushscribe is private.' },
  { id: 'b', start: 2, end: 4, text: 'Nothing (really) leaves the device.' },
]

describe('find', () => {
  it('finds literal text, ignoring case unless asked', () => {
    expect(findMatches(segs[0].text, 'hushscribe', false)).toEqual([0, 20])
    expect(findMatches(segs[0].text, 'hushscribe', true)).toEqual([20])
    expect(findMatches(segs[1].text, '(really)', false)).toEqual([8])
    expect(findMatches('abc', '', false)).toEqual([])
  })

  it('replaces all matches as one change', () => {
    const r = replaceAll(segs, 'hushscribe', 'Hushscribe', false)
    expect(r.count).toBe(2)
    expect(r.segments[0].text).toBe('Hushscribe is free. Hushscribe is private.')
    expect(r.segments[1]).toBe(segs[1])
    expect(replaceAll(segs, 'zzz', 'x', false).segments).toBe(segs)
  })

  it('treats $ in the replacement literally', () => {
    expect(replaceAll(segs, 'free', '$0', false).segments[0].text).toContain('is $0.')
  })

  it('replaces one match at an offset', () => {
    expect(replaceAt(segs, 'b', 8, 8, 'truly')[1].text).toBe('Nothing truly leaves the device.')
  })
})

describe('words in text', () => {
  const words = [
    { text: ' Hello', start: 0, end: 0.4 },
    { text: ' world.', start: 0.5, end: 1 },
  ]
  it('locates each word in the line text', () => {
    expect(wordOffsets('Hello world.', words).map((w) => [w.from, w.to])).toEqual([
      [0, 5],
      [6, 12],
    ])
  })
  it('finds the word being spoken', () => {
    expect(wordAt(words, 0.2)).toBe(0)
    expect(wordAt(words, 0.45)).toBe(0) // gap before the next word
    expect(wordAt(words, 0.7)).toBe(1)
    expect(wordAt(words, 2)).toBe(-1)
    expect(wordAt(words, -1)).toBe(-1)
  })
})
