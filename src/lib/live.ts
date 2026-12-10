import type { Segment } from './types'

/**
 * Live transcription works on short windows of the incoming audio. A window
 * ends at the first pause after some speech, so Whisper hears whole phrases
 * and the text appears a moment after each one. Long stretches without a pause
 * are cut at their quietest point, and silence is skipped without sending it.
 */

/** Seconds per level frame. */
export const FRAME = 0.02

/** Root-mean-square level of each 20 ms frame of `audio`. */
export function frameLevels(audio: Float32Array, sampleRate: number): Float32Array {
  const size = Math.round(FRAME * sampleRate)
  const n = Math.floor(audio.length / size)
  const out = new Float32Array(n)
  for (let f = 0; f < n; f++) {
    let sum = 0
    for (let i = f * size; i < (f + 1) * size; i++) sum += audio[i] * audio[i]
    out[f] = Math.sqrt(sum / size)
  }
  return out
}

export interface CutOptions {
  /** Silence this long after speech ends a window (seconds). */
  pause?: number
  /** Speech needed before a pause counts (seconds). */
  minSpeech?: number
  /** A window longer than this is cut at its quietest point (seconds). */
  maxWindow?: number
  /** Level below which a frame is quiet. Defaults to an adaptive noise floor. */
  threshold?: number
}

/** Where the pending audio should be cut, in frames: a window to transcribe, or silence to skip. */
export type CutPlan = { kind: 'speech'; end: number } | { kind: 'silence'; end: number } | null

/** Quiet threshold: a little above the noise floor (the 20th percentile level), never below a whisper. */
export function quietThreshold(levels: Float32Array): number {
  if (!levels.length) return 0.01
  const sorted = Float32Array.from(levels).sort()
  const floor = sorted[Math.floor(sorted.length * 0.2)]
  return Math.max(0.006, Math.min(0.05, floor * 3))
}

/**
 * Decide what to do with the audio not yet sent, given its frame levels.
 * Returns null to wait for more.
 */
export function planCut(levels: Float32Array, { pause = 0.5, minSpeech = 0.3, maxWindow = 8, threshold }: CutOptions = {}): CutPlan {
  const quiet = threshold ?? quietThreshold(levels)
  const pauseFrames = Math.round(pause / FRAME)
  const minSpeechFrames = Math.round(minSpeech / FRAME)
  const maxFrames = Math.round(maxWindow / FRAME)

  let voiced = 0
  let firstVoiced = -1
  let run = 0
  for (let f = 0; f < levels.length; f++) {
    if (levels[f] >= quiet) {
      voiced++
      if (firstVoiced < 0) firstVoiced = f
      run = 0
    } else {
      run++
      if (voiced >= minSpeechFrames && run >= pauseFrames) return { kind: 'speech', end: f - Math.floor(run / 2) }
    }
    if (f + 1 >= maxFrames && voiced >= minSpeechFrames) return { kind: 'speech', end: quietestIn(levels, Math.floor(maxFrames * 0.6), f + 1) }
  }
  // Only silence (or a click) so far: skip it, keeping a little before any sound that may be starting.
  if (voiced < minSpeechFrames) {
    const keep = firstVoiced >= 0 ? firstVoiced - Math.round(0.3 / FRAME) : levels.length - Math.round(0.3 / FRAME)
    if (keep >= Math.round(1 / FRAME)) return { kind: 'silence', end: keep }
  }
  return null
}

function quietestIn(levels: Float32Array, from: number, to: number): number {
  let best = to - 1
  for (let f = from; f < to; f++) if (levels[f] < levels[best]) best = f
  return best + 1
}

/** Segments the worker returned for a window starting at `offset` seconds, moved onto the recording's timeline. */
export function shiftSegments(segments: Segment[], offset: number): Segment[] {
  if (!offset) return segments
  return segments.map((s) => ({
    ...s,
    start: s.start + offset,
    end: s.end + offset,
    ...(s.words ? { words: s.words.map((w) => ({ ...w, start: w.start + offset, end: w.end + offset })) } : null),
  }))
}

/** "Recording 10 Dec 2026, 14:03" in the user's locale. */
export function recordingName(kind: 'mic' | 'tab', when = new Date()): string {
  const stamp = when.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return `${kind === 'tab' ? 'Tab recording' : 'Recording'} ${stamp}`
}

/**
 * Streaming resampler to 16 kHz (or any lower rate): each output sample is the
 * average of the input it covers, which also filters out most of what would
 * alias. Keeps its position between calls so chunk edges don't click.
 */
export class Resampler {
  private ratio: number
  private pos = 0
  private acc = 0
  private count = 0
  constructor(from: number, to: number) {
    this.ratio = from / to
  }
  push(input: Float32Array): Float32Array {
    if (this.ratio === 1) return input.slice()
    const out = new Float32Array(Math.ceil((input.length + this.pos) / this.ratio) + 1)
    let n = 0
    for (let i = 0; i < input.length; i++) {
      this.acc += input[i]
      this.count++
      this.pos++
      if (this.pos >= this.ratio) {
        out[n++] = this.acc / this.count
        this.pos -= this.ratio
        this.acc = 0
        this.count = 0
      }
    }
    return out.subarray(0, n)
  }
}
