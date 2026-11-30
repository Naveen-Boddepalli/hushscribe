import { describe, expect, it } from 'vitest'
import { captionAt } from './captions'

const segs = [
  { id: 'a', start: 0, end: 2, text: 'one' },
  { id: 'b', start: 2, end: 4.5, text: 'two' },
  { id: 'c', start: 6, end: 8, text: 'three' },
]

describe('captionAt', () => {
  it('returns the segment on screen', () => {
    expect(captionAt(segs, 0)).toBe('one')
    expect(captionAt(segs, 1.99)).toBe('one')
    expect(captionAt(segs, 2)).toBe('two')
    expect(captionAt(segs, 7)).toBe('three')
  })
  it('is empty in gaps and outside the transcript', () => {
    expect(captionAt(segs, 5)).toBe('')
    expect(captionAt(segs, 9)).toBe('')
    expect(captionAt([], 1)).toBe('')
  })
})
