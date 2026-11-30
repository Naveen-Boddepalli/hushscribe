import { describe, expect, it } from 'vitest'
import { chunkAudio } from './chunk'

const SR = 1000 // small sample rate keeps tests fast

function tone(seconds: number, amp = 0.5) {
  const a = new Float32Array(seconds * SR)
  for (let i = 0; i < a.length; i++) a[i] = amp * Math.sin(i / 3)
  return a
}

describe('chunkAudio', () => {
  it('returns one chunk for short audio', () => {
    const c = chunkAudio(tone(10), { sampleRate: SR })
    expect(c).toEqual([{ start: 0, end: 10 * SR, silent: false }])
  })

  it('covers the whole input without gaps and keeps chunks ≤ max', () => {
    const audio = tone(100)
    const c = chunkAudio(audio, { sampleRate: SR, maxSeconds: 28 })
    expect(c[0].start).toBe(0)
    expect(c.at(-1)!.end).toBe(audio.length)
    for (let i = 1; i < c.length; i++) expect(c[i].start).toBe(c[i - 1].end)
    for (const ch of c) expect(ch.end - ch.start).toBeLessThanOrEqual(28 * SR)
  })

  it('cuts at a quiet gap', () => {
    const audio = tone(40)
    audio.fill(0, 20 * SR, 21 * SR) // 1 s of silence at 20 s
    const c = chunkAudio(audio, { sampleRate: SR })
    expect(c[0].end).toBeGreaterThanOrEqual(20 * SR)
    expect(c[0].end).toBeLessThanOrEqual(21 * SR)
  })

  it('flags silent chunks', () => {
    const audio = new Float32Array(60 * SR)
    audio.set(tone(10), 0)
    const c = chunkAudio(audio, { sampleRate: SR })
    expect(c[0].silent).toBe(false)
    expect(c.at(-1)!.silent).toBe(true)
  })
})
