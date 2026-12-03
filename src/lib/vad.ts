import { frameRms, type Chunk } from './chunk'

/** Silero VAD v5 at 16 kHz scores 512-sample (32 ms) windows. */
export const VAD_WINDOW = 512

export interface SpeechOptions {
  sampleRate: number
  /** Probability that starts speech. */
  threshold?: number
  /** Probability below which speech may end (hysteresis). */
  negThreshold?: number
  /** Silence this long ends a speech region. */
  minSilenceSeconds?: number
  /** Regions shorter than this are dropped as clicks or breaths. */
  minSpeechSeconds?: number
  /** Padding added on both sides so first and last words aren't clipped. */
  padSeconds?: number
}

/** Speech regions in samples (end exclusive), from per-window probabilities. */
export function speechRegions(probs: ArrayLike<number>, totalSamples: number, opts: SpeechOptions) {
  const {
    sampleRate,
    threshold = 0.5,
    negThreshold = threshold - 0.15,
    minSilenceSeconds = 0.3,
    minSpeechSeconds = 0.25,
    padSeconds = 0.2,
  } = opts
  const win = VAD_WINDOW
  const minSilence = Math.round((minSilenceSeconds * sampleRate) / win)
  const minSpeech = minSpeechSeconds * sampleRate
  const pad = Math.round(padSeconds * sampleRate)

  const raw: Array<[number, number]> = []
  let start = -1
  let quiet = 0
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i]
    if (start < 0) {
      if (p >= threshold) {
        start = i
        quiet = 0
      }
    } else if (p < negThreshold) {
      if (++quiet >= minSilence) {
        raw.push([start * win, (i - quiet + 1) * win])
        start = -1
      }
    } else {
      quiet = 0
    }
  }
  if (start >= 0) raw.push([start * win, totalSamples])

  // Pad, clamp, drop tiny regions, merge overlaps.
  const out: Array<[number, number]> = []
  for (const [s, e] of raw) {
    if (e - s < minSpeech) continue
    const ps = Math.max(0, s - pad)
    const pe = Math.min(totalSamples, e + pad)
    const prev = out[out.length - 1]
    if (prev && ps <= prev[1]) prev[1] = Math.max(prev[1], pe)
    else out.push([ps, pe])
  }
  return out
}

export interface SustainOptions {
  sampleRate: number
  /** Longest stretch a region may be carried past Silero's end (a held note). */
  maxSustainSeconds?: number
  /** Loudness is averaged over this long, so a sung vibrato or a drum hit doesn't break it. */
  smoothSeconds?: number
  /** A window counts as loud at this share of the speech's median loudness... */
  speechRatio?: number
  /** ...and at this multiple of the file's background loudness (its quietest 2%). */
  backgroundRatio?: number
  /** Floor for the background, the energy splitter's silence level. */
  silenceRms?: number
}

/**
 * Which VAD windows are as loud as the speech around them. Silero scores a
 * held sung note as non-speech (it's trained to ignore music), though it's
 * as loud as the sung words; a music bed or room tone is quieter than both.
 */
export function loudWindows(audio: Float32Array, regions: Array<[number, number]>, opts: SustainOptions): Uint8Array {
  const { sampleRate, smoothSeconds = 0.25, speechRatio = 0.5, backgroundRatio = 1.5, silenceRms = 0.005 } = opts
  const n = Math.ceil(audio.length / VAD_WINDOW)
  const energy = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = i * VAD_WINDOW
    const e = Math.min(audio.length, s + VAD_WINDOW)
    let sum = 0
    for (let k = s; k < e; k++) sum += audio[k] * audio[k]
    energy[i] = sum / Math.max(1, e - s)
  }
  // RMS over a centred window of `half` windows each side.
  const half = Math.max(0, Math.round((smoothSeconds * sampleRate) / VAD_WINDOW / 2))
  const level = new Float64Array(n)
  let acc = 0
  for (let i = 0; i < Math.min(n, half); i++) acc += energy[i]
  for (let i = 0; i < n; i++) {
    if (i + half < n) acc += energy[i + half]
    if (i - half - 1 >= 0) acc -= energy[i - half - 1]
    const count = Math.min(n - 1, i + half) - Math.max(0, i - half) + 1
    level[i] = Math.sqrt(Math.max(0, acc) / count)
  }

  const inSpeech: number[] = []
  for (const [s, e] of regions) for (let i = Math.floor(s / VAD_WINDOW); i < Math.min(n, Math.ceil(e / VAD_WINDOW)); i++) inSpeech.push(level[i])
  const mask = new Uint8Array(n)
  if (!inSpeech.length) return mask
  const background = Math.max(silenceRms, quantile(Array.from(level), 0.02))
  const threshold = Math.max(speechRatio * quantile(inSpeech, 0.5), backgroundRatio * background)
  for (let i = 0; i < n; i++) mask[i] = level[i] >= threshold ? 1 : 0
  return mask
}

function quantile(values: number[], q: number): number {
  const sorted = values.sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
}

/**
 * Carry each speech region on while the audio stays as loud as speech, so a
 * held note at the end of a sung line reaches Whisper instead of being cut.
 * The note must end: a loud stretch that runs maxSustainSeconds, or to the end
 * of the file, without dropping back or reaching the next region is a music
 * bed, and the region keeps its end. Regions that now meet are merged.
 */
export function sustainRegions(regions: Array<[number, number]>, loud: Uint8Array, totalSamples: number, opts: SustainOptions) {
  const { sampleRate, maxSustainSeconds = 8 } = opts
  const maxWindows = Math.round((maxSustainSeconds * sampleRate) / VAD_WINDOW)
  const out: Array<[number, number]> = []
  regions.forEach(([s, e], k) => {
    const next = k + 1 < regions.length ? Math.floor(regions[k + 1][0] / VAD_WINDOW) : Infinity
    const from = Math.floor(e / VAD_WINDOW)
    const limit = Math.min(loud.length, from + maxWindows, next)
    let i = from
    while (i < limit && loud[i]) i++
    const ended = i >= next || (i < loud.length && !loud[i])
    // Reaching the next region joins it exactly (window boundaries round down).
    const end = !ended ? e : i >= next ? regions[k + 1][0] : Math.min(totalSamples, Math.max(e, i * VAD_WINDOW))
    const prev = out[out.length - 1]
    if (prev && s <= prev[1]) prev[1] = Math.max(prev[1], end)
    else out.push([s, end])
  })
  return out
}

export interface SpeechChunkOptions extends SpeechOptions, Omit<SustainOptions, 'sampleRate'> {
  maxSeconds?: number
  minSeconds?: number
  /** A silence at least this long always closes the current chunk. */
  breakSeconds?: number
}

/**
 * Group speech regions into Whisper-sized chunks (≤ maxSeconds). Silence
 * between chunks is never sent to the model, which is where it hallucinates.
 * A single region longer than maxSeconds is split at its least speech-like
 * window between minSeconds and maxSeconds. With `audio`, regions carry on
 * through held notes (see sustainRegions), and a split avoids loud windows.
 */
export function chunkBySpeech(probs: ArrayLike<number>, totalSamples: number, opts: SpeechChunkOptions, audio?: Float32Array): Chunk[] {
  const { sampleRate, maxSeconds = 28, minSeconds = 12, breakSeconds = 3 } = opts
  const maxLen = Math.round(maxSeconds * sampleRate)
  const minLen = Math.round(minSeconds * sampleRate)
  const breakLen = breakSeconds * sampleRate

  let regions = speechRegions(probs, totalSamples, opts)
  let score: ArrayLike<number> = probs
  if (audio && regions.length) {
    const loud = loudWindows(audio, regions, opts)
    regions = sustainRegions(regions, loud, totalSamples, opts)
    // A held note scores low but is no place to cut: count loud windows as speech-like.
    score = Float32Array.from({ length: probs.length }, (_, i) => (loud[i] ? Math.max(probs[i], 0.5) : probs[i]))
  }

  // Split overlong regions first.
  const pieces: Array<[number, number]> = []
  for (const [s, e] of regions) {
    let pos = s
    while (e - pos > maxLen) {
      const cut = quietestWindow(score, pos + minLen, pos + maxLen)
      pieces.push([pos, cut])
      pos = cut
    }
    pieces.push([pos, e])
  }

  const chunks: Chunk[] = []
  for (const [s, e] of pieces) {
    const cur = chunks[chunks.length - 1]
    if (cur && e - cur.start <= maxLen && s - cur.end < breakLen) cur.end = e
    else chunks.push({ start: s, end: e, silent: false })
  }
  return chunks
}

/**
 * Sample offset of the least speech-like window boundary within [from, to).
 * Scores are averaged over about 0.3 s, so a pause between lines beats a gap
 * between two syllables; the window's own score breaks ties.
 */
function quietestWindow(probs: ArrayLike<number>, from: number, to: number, half = 5): number {
  const first = Math.ceil(from / VAD_WINDOW)
  const last = Math.min(probs.length - 1, Math.floor(to / VAD_WINDOW) - 1)
  let best = last
  let bestScore = Infinity
  for (let i = first; i <= last; i++) {
    let sum = 0
    let count = 0
    for (let k = Math.max(0, i - half); k <= Math.min(probs.length - 1, i + half); k++, count++) sum += probs[k]
    const score = sum / count + probs[i] * 1e-3
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  }
  return Math.max(from, Math.min(to, best * VAD_WINDOW + VAD_WINDOW / 2))
}

export interface CoverageOptions {
  sampleRate: number
  frameSeconds?: number
  /** RMS below this counts as silence (same level as the energy splitter). */
  silenceRms?: number
}

/**
 * How much of the file's audible audio `chunks` cover. Silero is trained to
 * ignore music, so singing (and speech under a loud music bed) scores as
 * non-speech: a song comes back as a second or two of "speech" and the rest is
 * never transcribed. A low share means the VAD missed most of what's there.
 */
export function audibleCoverage(audio: Float32Array, chunks: Chunk[], opts: CoverageOptions) {
  const { sampleRate, frameSeconds = 0.02, silenceRms = 0.005 } = opts
  const frame = Math.max(1, Math.round(frameSeconds * sampleRate))
  let audible = 0
  let covered = 0
  let c = 0
  for (let f = 0; f < audio.length; f += frame) {
    if (frameRms(audio, f, Math.min(audio.length, f + frame)) < silenceRms) continue
    audible++
    const mid = f + frame / 2
    while (c < chunks.length && chunks[c].end <= mid) c++
    if (c < chunks.length && chunks[c].start <= mid) covered++
  }
  return { audibleSeconds: (audible * frame) / sampleRate, coverage: audible ? covered / audible : 1 }
}
