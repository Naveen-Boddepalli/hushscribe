import { describe, expect, it } from 'vitest'
import { splitWords, spreadWords } from './spread'

describe('splitWords', () => {
  it('keeps the leading space of every word after the first', () => {
    expect(splitWords('  Hello there, world. ')).toEqual(['Hello', ' there,', ' world.'])
    expect(splitWords('   ')).toEqual([])
  })
})

describe('spreadWords', () => {
  it('shares the time out by word length, in order, without gaps', () => {
    const w = spreadWords('a bb cccc', [], 3)
    expect(w.map((x) => x.text)).toEqual(['a', ' bb', ' cccc'])
    expect(w[0].timestamp[0]).toBe(0)
    expect(w[2].timestamp[1]).toBe(3)
    for (let i = 1; i < w.length; i++) expect(w[i].timestamp[0]).toBeCloseTo(w[i - 1].timestamp[1] as number, 2)
    const len = (i: number) => (w[i].timestamp[1] as number) - w[i].timestamp[0]
    expect(len(2)).toBeGreaterThan(len(1))
    expect(len(1)).toBeGreaterThan(len(0) - 1e-9)
  })

  it('puts pauses between words, never inside one', () => {
    // Two bursts of speech with a long pause between them.
    const w = spreadWords('one two three four', [
      [0, 1],
      [3, 4],
    ], 4)
    for (const x of w) {
      const [s, e] = x.timestamp as [number, number]
      const inside = (a: number, b: number) => s >= a - 1e-6 && e <= b + 1e-6
      expect(inside(0, 1) || inside(3, 4)).toBe(true)
    }
    expect(w[0].timestamp[0]).toBe(0)
    expect(w.at(-1)!.timestamp[1]).toBe(4)
  })

  it('returns nothing for no text', () => {
    expect(spreadWords('', [[0, 1]], 1)).toEqual([])
  })
})
