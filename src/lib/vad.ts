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

export interface SpeechChunkOptions extends SpeechOptions {
  maxSeconds?: number
  minSeconds?: number
  /** A silence at least this long always closes the current chunk. */
  breakSeconds?: number
}

/**
 * Group speech regions into Whisper-sized chunks (≤ maxSeconds). Silence
 * between chunks is never sent to the model, which is where it hallucinates.
 * A single region longer than maxSeconds is split at its least speech-like
 * window between minSeconds and maxSeconds.
 */
export function chunkBySpeech(probs: ArrayLike<number>, totalSamples: number, opts: SpeechChunkOptions): Chunk[] {
  const { sampleRate, maxSeconds = 28, minSeconds = 12, breakSeconds = 3 } = opts
  const maxLen = Math.round(maxSeconds * sampleRate)
  const minLen = Math.round(minSeconds * sampleRate)
  const breakLen = breakSeconds * sampleRate

  // Split overlong regions first.
  const pieces: Array<[number, number]> = []
  for (const [s, e] of speechRegions(probs, totalSamples, opts)) {
    let pos = s
    while (e - pos > maxLen) {
      const cut = quietestWindow(probs, pos + minLen, pos + maxLen)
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

/** Sample offset of the lowest-probability window boundary within [from, to). */
function quietestWindow(probs: ArrayLike<number>, from: number, to: number): number {
  const first = Math.ceil(from / VAD_WINDOW)
  const last = Math.floor(to / VAD_WINDOW) - 1
  let best = last
  let bestP = Infinity
  for (let i = first; i <= last && i < probs.length; i++) {
    if (probs[i] < bestP) {
      bestP = probs[i]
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
