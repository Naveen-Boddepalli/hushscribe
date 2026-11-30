import { describe, expect, it } from 'vitest'
import { computePeaks, peakBetween } from './peaks'

describe('peaks', () => {
  it('takes the loudest sample in each 10 ms bin', () => {
    const audio = new Float32Array(16000) // 1 s at 16 kHz
    audio[10] = -0.5
    audio[200] = 1
    const p = computePeaks(audio, 16000)
    expect(p.length).toBe(100)
    expect(p[0]).toBe(128)
    expect(p[1]).toBe(255)
    expect(p[2]).toBe(0)
  })
  it('reads the highest peak over a time range', () => {
    const p = new Uint8Array([0, 51, 255, 0])
    expect(peakBetween(p, 0, 0.02)).toBeCloseTo(0.2)
    expect(peakBetween(p, 0, 0.04)).toBe(1)
    expect(peakBetween(p, 0.03, 0.031)).toBe(0)
  })
})
