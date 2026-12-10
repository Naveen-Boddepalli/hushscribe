import { describe, expect, it } from 'vitest'
import { FRAME, frameLevels, planCut, quietThreshold, Resampler, shiftSegments } from './live'

/** Levels from a pattern of [seconds, level] runs. */
function levels(...runs: [number, number][]): Float32Array {
  const out: number[] = []
  for (const [s, l] of runs) for (let i = 0; i < Math.round(s / FRAME); i++) out.push(l)
  return Float32Array.from(out)
}
const sec = (frames: number) => Math.round(frames * FRAME * 100) / 100

describe('frameLevels', () => {
  it('measures each 20 ms frame', () => {
    const a = new Float32Array(16000)
    a.fill(0.5, 8000)
    const l = frameLevels(a, 16000)
    expect(l.length).toBe(50)
    expect(l[0]).toBe(0)
    expect(l[49]).toBeCloseTo(0.5)
  })
})

describe('planCut', () => {
  const opts = { threshold: 0.05 }
  it('waits while someone is still talking', () => {
    expect(planCut(levels([2, 0.2]), opts)).toBeNull()
    expect(planCut(levels([2, 0.2], [0.3, 0]), opts)).toBeNull()
  })
  it('ends a window in the middle of the first pause after speech', () => {
    const plan = planCut(levels([0.5, 0], [2, 0.2], [1, 0], [1, 0.2]), opts)
    expect(plan?.kind).toBe('speech')
    expect(sec(plan!.end)).toBeCloseTo(2.75, 1)
  })
  it('cuts a long run of speech at its quietest point', () => {
    const plan = planCut(levels([10, 0.3], [0.2, 0.08], [6, 0.3]), { ...opts, maxWindow: 15 })
    expect(plan?.kind).toBe('speech')
    expect(sec(plan!.end)).toBeGreaterThan(10)
    expect(sec(plan!.end)).toBeLessThanOrEqual(10.2)
  })
  it('skips silence, keeping a moment before a sound that may be speech', () => {
    expect(planCut(levels([3, 0]), opts)).toEqual({ kind: 'silence', end: Math.round(2.7 / FRAME) })
    expect(planCut(levels([3, 0], [0.1, 0.2]), opts)).toEqual({ kind: 'silence', end: Math.round(2.7 / FRAME) })
    expect(planCut(levels([0.5, 0]), opts)).toBeNull()
  })
  it('ignores a click that is too short to be speech', () => {
    expect(planCut(levels([0.1, 0.4], [0.8, 0]), opts)).toBeNull()
  })
})

describe('quietThreshold', () => {
  it('sits above the noise floor', () => {
    expect(quietThreshold(levels([3, 0.01], [1, 0.3]))).toBeCloseTo(0.03)
    expect(quietThreshold(levels([3, 0]))).toBe(0.006)
  })
})

describe('shiftSegments', () => {
  it('moves lines and words by the window offset', () => {
    const [s] = shiftSegments([{ id: 'a', start: 1, end: 2, text: 'hi', words: [{ text: 'hi', start: 1, end: 2 }] }], 10)
    expect([s.start, s.end, s.words![0].start]).toEqual([11, 12, 11])
  })
})

describe('Resampler', () => {
  it('turns 48 kHz into 16 kHz across chunk edges', () => {
    const r = new Resampler(48000, 16000)
    const tone = (n: number, from: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 440 * (from + i)) / 48000))
    const a = r.push(tone(1000, 0))
    const b = r.push(tone(2000, 1000))
    expect(a.length + b.length).toBe(1000)
    // Still a 440 Hz tone.
    const all = Float32Array.from([...a, ...b])
    let crossings = 0
    for (let i = 1; i < all.length; i++) if (all[i - 1] < 0 !== all[i] < 0) crossings++
    expect(Math.round(crossings / 2 / (all.length / 16000))).toBeGreaterThan(430)
    expect(Math.round(crossings / 2 / (all.length / 16000))).toBeLessThan(450)
  })
  it('handles rates that do not divide evenly', () => {
    const r = new Resampler(44100, 16000)
    let n = 0
    for (let i = 0; i < 100; i++) n += r.push(new Float32Array(441)).length
    expect(Math.abs(n - 16000)).toBeLessThanOrEqual(1)
  })
})
