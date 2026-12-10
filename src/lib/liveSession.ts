import { SAMPLE_RATE } from './audio'
import { FRAME, frameLevels, planCut, quietThreshold, shiftSegments } from './live'
import type { LiveCapture } from './liveCapture'
import type { Transcriber } from './transcriber'
import type { Segment, SubtitleRules } from './types'

interface Options {
  language: string
  task: 'transcribe' | 'translate'
  vocabulary?: string
  rules: SubtitleRules
}

interface Callbacks {
  onSegments: (segments: Segment[]) => void
  onLanguage: (code: string) => void
  /** Seconds heard so far, and seconds of it already transcribed or skipped. */
  onProgress: (heard: number, done: number) => void
}

/** How often to look for the end of a phrase. */
const TICK_MS = 250
/** Seconds of level history used to judge what counts as quiet. */
const FLOOR_SECONDS = 30
const FRAME_SAMPLES = Math.round(FRAME * SAMPLE_RATE)

/**
 * Feeds a live capture to Whisper one phrase at a time (see lib/live.ts). One
 * window is transcribed at a time; if the model is slower than speech, audio
 * waits and later windows catch up. `finish` transcribes whatever is left.
 */
export class LiveSession {
  private capture: LiveCapture
  private transcriber: Transcriber
  private opts: Options
  private cb: Callbacks
  /** First sample not yet sent or skipped. */
  private cursor = 0
  private running: Promise<void> | null = null
  private timer = 0
  private last: Segment | undefined
  private history: number[] = []
  private stopped = false

  constructor(capture: LiveCapture, transcriber: Transcriber, opts: Options, cb: Callbacks) {
    this.capture = capture
    this.transcriber = transcriber
    this.opts = { ...opts }
    this.cb = cb
  }

  start() {
    this.timer = window.setInterval(() => this.tick(), TICK_MS)
  }

  private tick() {
    const heard = this.capture.samples
    this.cb.onProgress(heard / SAMPLE_RATE, this.cursor / SAMPLE_RATE)
    if (this.running || this.stopped || heard - this.cursor < SAMPLE_RATE / 2) return
    const audio = this.capture.read(this.cursor, heard)
    const levels = frameLevels(audio, SAMPLE_RATE)
    const plan = planCut(levels, { threshold: quietThreshold(Float32Array.from([...this.history, ...levels])) })
    if (!plan) return
    const end = this.cursor + plan.end * FRAME_SAMPLES
    this.remember(levels.subarray(0, plan.end))
    if (plan.kind === 'silence') {
      this.advance(end)
      return
    }
    this.send(audio.subarray(0, plan.end * FRAME_SAMPLES), this.cursor)
    this.advance(end)
  }

  private remember(levels: Float32Array) {
    for (const l of levels) this.history.push(l)
    const max = FLOOR_SECONDS / FRAME
    if (this.history.length > max) this.history.splice(0, this.history.length - max)
  }

  private advance(to: number) {
    this.cursor = to
    this.capture.drop(to)
  }

  /** Transcribe one window starting at sample `start`. */
  private send(audio: Float32Array, start: number) {
    const offset = start / SAMPLE_RATE
    this.running = this.transcriber
      .run({
        audio,
        fromSeconds: 0,
        language: this.opts.language,
        task: this.opts.task,
        vocabulary: this.opts.vocabulary,
        lastSegment: this.last,
        rules: this.opts.rules,
        // Detected from the first phrase, then kept for the rest.
        onLanguage: (code) => {
          this.opts.language = code
          this.cb.onLanguage(code)
        },
        onSegments: (segs) => {
          if (!segs.length) return
          const moved = shiftSegments(segs, offset)
          this.last = moved[moved.length - 1]
          this.cb.onSegments(moved)
        },
      })
      .then(
        () => undefined,
        (err) => console.error('Live transcription failed for a phrase', err),
      )
      .finally(() => {
        this.running = null
      })
  }

  /** Stop looking for phrases, transcribe what's left, and resolve when all text is in. */
  async finish() {
    this.stopped = true
    clearInterval(this.timer)
    await this.running
    const heard = this.capture.samples
    if (heard - this.cursor > SAMPLE_RATE * 0.3) {
      // The worker finds the phrases in the rest itself.
      this.send(this.capture.read(this.cursor, heard), this.cursor)
      this.advance(heard)
      await this.running
    }
    this.cb.onProgress(heard / SAMPLE_RATE, heard / SAMPLE_RATE)
  }

  /** Stop without transcribing the rest. */
  cancel() {
    this.stopped = true
    clearInterval(this.timer)
    this.transcriber.cancel()
  }
}
