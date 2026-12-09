import { describe, expect, it } from 'vitest'
import { clip, lineTarget } from './mediaSession'
import type { Segment } from './types'

const seg = (id: string, start: number, end: number): Segment => ({ id, start, end, text: id })
const lines = [seg('a', 1, 4), seg('b', 5, 9), seg('c', 10, 14)]

describe('lineTarget', () => {
  it('goes to the start of the next line', () => {
    expect(lineTarget(lines, 0, 'next')).toBe(1)
    expect(lineTarget(lines, 6, 'next')).toBe(10)
    // Sitting on a line's start still moves on.
    expect(lineTarget(lines, 5, 'next')).toBe(10)
    expect(lineTarget(lines, 12, 'next')).toBeNull()
  })

  it('restarts the current line, or goes back one if it just began', () => {
    expect(lineTarget(lines, 8, 'previous')).toBe(5)
    expect(lineTarget(lines, 5.5, 'previous')).toBe(1)
    // In the gap after a line counts as that line.
    expect(lineTarget(lines, 9.5, 'previous')).toBe(5)
  })

  it('goes to the very start before the first line', () => {
    expect(lineTarget(lines, 1.5, 'previous')).toBe(0)
    expect(lineTarget(lines, 0.5, 'previous')).toBe(0)
    expect(lineTarget(lines, 0, 'previous')).toBeNull()
    expect(lineTarget([], 3, 'previous')).toBeNull()
    expect(lineTarget([], 3, 'next')).toBeNull()
  })
})

describe('clip', () => {
  it('keeps short lines and tidies whitespace', () => {
    expect(clip('  Hello   there\n')).toBe('Hello there')
  })

  it('shortens long lines with an ellipsis', () => {
    const out = clip('word '.repeat(40), 20)
    expect(out.length).toBeLessThanOrEqual(20)
    expect(out.endsWith('…')).toBe(true)
  })
})
