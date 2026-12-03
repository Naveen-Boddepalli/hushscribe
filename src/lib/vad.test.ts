import { describe, expect, it } from 'vitest'
import { audibleCoverage, chunkBySpeech, loudWindows, speechRegions, sustainRegions, VAD_WINDOW } from './vad'

const SR = 16000
/** Probabilities for `seconds` of audio, speech where `isSpeech(t)` holds. */
function probsFor(seconds: number, isSpeech: (t: number) => boolean) {
  const n = Math.ceil((seconds * SR) / VAD_WINDOW)
  return Float32Array.from({ length: n }, (_, i) => (isSpeech((i * VAD_WINDOW) / SR) ? 0.9 : 0.05))
}
const secs = (samples: number) => samples / SR

describe('speechRegions', () => {
  it('finds padded speech regions and ignores silence', () => {
    const probs = probsFor(10, (t) => (t >= 2 && t < 4) || (t >= 7 && t < 8))
    const r = speechRegions(probs, 10 * SR, { sampleRate: SR })
    expect(r).toHaveLength(2)
    expect(secs(r[0][0])).toBeCloseTo(1.8, 1)
    expect(secs(r[0][1])).toBeCloseTo(4.2, 1)
    expect(secs(r[1][0])).toBeCloseTo(6.8, 1)
  })

  it('bridges short pauses and drops blips', () => {
    const probs = probsFor(6, (t) => (t >= 1 && t < 2) || (t >= 2.15 && t < 3) || (t >= 5 && t < 5.1))
    const r = speechRegions(probs, 6 * SR, { sampleRate: SR })
    expect(r).toHaveLength(1)
    expect(secs(r[0][1])).toBeCloseTo(3.2, 1)
  })

  it('returns nothing for pure silence', () => {
    expect(speechRegions(probsFor(30, () => false), 30 * SR, { sampleRate: SR })).toEqual([])
  })
})

describe('chunkBySpeech', () => {
  it('groups nearby speech and splits at long silences', () => {
    const probs = probsFor(40, (t) => (t >= 1 && t < 5) || (t >= 6 && t < 9) || (t >= 20 && t < 25))
    const c = chunkBySpeech(probs, 40 * SR, { sampleRate: SR })
    expect(c).toHaveLength(2)
    expect(secs(c[0].start)).toBeCloseTo(0.8, 1)
    expect(secs(c[0].end)).toBeCloseTo(9.2, 1)
    expect(secs(c[1].start)).toBeCloseTo(19.8, 1)
  })

  it('keeps every chunk within the max length', () => {
    const probs = probsFor(100, (t) => t % 10 < 9)
    const c = chunkBySpeech(probs, 100 * SR, { sampleRate: SR })
    for (const ch of c) expect(ch.end - ch.start).toBeLessThanOrEqual(28 * SR)
    expect(c.length).toBeGreaterThanOrEqual(4)
  })

  it('splits one long monologue at its quietest point', () => {
    const probs = probsFor(60, () => true)
    probs[Math.round((20 * SR) / VAD_WINDOW)] = 0.4
    const c = chunkBySpeech(probs, 60 * SR, { sampleRate: SR })
    expect(secs(c[0].end)).toBeCloseTo(20, 0)
    for (const ch of c) expect(ch.end - ch.start).toBeLessThanOrEqual(28 * SR)
    expect(c.at(-1)!.end).toBe(60 * SR)
  })
})

describe('audibleCoverage', () => {
  const sound = (seconds: number) => Float32Array.from({ length: seconds * SR }, (_, i) => 0.3 * Math.sin(i / 5))
  const at = (s: number, e: number) => ({ start: s * SR, end: e * SR, silent: false })

  it('measures the share of audible audio inside the chunks', () => {
    const audio = sound(30)
    const { audibleSeconds, coverage } = audibleCoverage(audio, [at(0, 1.5)], { sampleRate: SR })
    expect(audibleSeconds).toBeCloseTo(30, 0)
    expect(coverage).toBeCloseTo(0.05, 2)
  })

  it('ignores silence outside the chunks', () => {
    const audio = sound(30)
    audio.fill(0, 10 * SR) // only the first 10 s make a sound
    const { audibleSeconds, coverage } = audibleCoverage(audio, [at(0, 4), at(5, 10)], { sampleRate: SR })
    expect(audibleSeconds).toBeCloseTo(10, 0)
    expect(coverage).toBeCloseTo(0.9, 2)
  })

  it('counts an all-silent file as fully covered', () => {
    expect(audibleCoverage(new Float32Array(10 * SR), [], { sampleRate: SR })).toEqual({ audibleSeconds: 0, coverage: 1 })
  })
})

describe('held notes', () => {
  /** A tone whose amplitude at time t is `level(t)`. */
  const audioFor = (seconds: number, level: (t: number) => number) =>
    Float32Array.from({ length: seconds * SR }, (_, i) => level(i / SR) * Math.sin(i / 3))
  // Sung words 1–3 s and 8–10 s, a held note 3–7 s that Silero scores as non-speech.
  const sungProbs = () => probsFor(12, (t) => (t >= 1 && t < 3) || (t >= 8 && t < 10))

  it('carries a region through a note as loud as the words', () => {
    const audio = audioFor(12, (t) => (t >= 1 && t < 7) || (t >= 8 && t < 10) ? 0.3 : 0)
    const c = chunkBySpeech(sungProbs(), 12 * SR, { sampleRate: SR, breakSeconds: 0.5 }, audio)
    // Without audio the 3–8 s gap splits the song in two and drops the note.
    expect(chunkBySpeech(sungProbs(), 12 * SR, { sampleRate: SR, breakSeconds: 0.5 })).toHaveLength(2)
    expect(secs(c[0].end)).toBeGreaterThanOrEqual(7)
  })

  it('leaves a file that is loud throughout to Silero', () => {
    // No quieter background to compare with (a loud music bed under speech).
    const audio = audioFor(12, () => 0.3)
    expect(chunkBySpeech(sungProbs(), 12 * SR, { sampleRate: SR, breakSeconds: 0.5 }, audio)).toHaveLength(2)
  })

  it('stops at a quieter music bed', () => {
    // Words at 0.3 over a 0.1 bed everywhere: the bed alone is not speech.
    const audio = audioFor(12, (t) => ((t >= 1 && t < 3) || (t >= 8 && t < 10) ? 0.3 : 0.1))
    const c = chunkBySpeech(sungProbs(), 12 * SR, { sampleRate: SR, breakSeconds: 0.5 }, audio)
    expect(c).toHaveLength(2)
    expect(secs(c[0].end)).toBeLessThan(3.6)
  })

  it('carries on only for a note that ends', () => {
    const probs = probsFor(30, (t) => t >= 1 && t < 3)
    const sustained = (loudUntil: number, maxSustainSeconds = 8) => {
      const audio = audioFor(30, (t) => (t >= 1 && t < loudUntil ? 0.3 : 0))
      const regions = speechRegions(probs, 30 * SR, { sampleRate: SR })
      const loud = loudWindows(audio, regions, { sampleRate: SR })
      return secs(sustainRegions(regions, loud, 30 * SR, { sampleRate: SR, maxSustainSeconds })[0][1])
    }
    expect(sustained(6)).toBeCloseTo(6, 0) // a 3 s note
    expect(sustained(20)).toBeCloseTo(3.2, 1) // still going after 8 s: a music bed
    expect(sustained(6, 2)).toBeCloseTo(3.2, 1) // longer than the limit
    expect(sustained(30)).toBeCloseTo(3.2, 1) // loud to the end of the file
  })

  it('never cuts an overlong chunk inside a held note', () => {
    // 30 s of singing; Silero dips to zero during a note at 16–20 s, and at a breath at 25 s.
    const audio = audioFor(40, (t) => (t >= 5 && t < 35 && Math.abs(t - 25) > 0.2 ? 0.3 : 0))
    const probs = probsFor(40, (t) => t >= 5 && t < 35 && !(t >= 16 && t < 20) && Math.abs(t - 25) > 0.2)
    const c = chunkBySpeech(probs, 40 * SR, { sampleRate: SR }, audio)
    expect(secs(c[0].start)).toBeCloseTo(4.8, 1)
    expect(secs(c[0].end)).toBeCloseTo(25, 0)
  })
})
