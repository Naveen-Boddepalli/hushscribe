import type { Segment, SubtitleRules } from '../lib/types'
import type { ModelChoice } from '../lib/models'

export type ChunkMethod = 'silero' | 'energy'

export type ToWorker =
  | { type: 'load'; model: ModelChoice }
  | {
      type: 'transcribe'
      jobId: number
      audio: Float32Array
      /** Skip audio before this point (resume support). */
      fromSeconds: number
      language: string
      /** 'translate' outputs English (Whisper's built-in translation). */
      task: 'transcribe' | 'translate'
      /** Names and jargon to steer spelling (see lib/vocabulary). */
      vocabulary?: string
      lastSegment?: Segment
      rules: SubtitleRules
    }
  | { type: 'cancel'; jobId: number }

export type FromWorker =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready'; device: string; loadMs: number }
  /** Voice activity detection progress, 0 to 1. */
  | { type: 'vad'; jobId: number; progress: number }
  | { type: 'chunks'; jobId: number; method: ChunkMethod; count: number; speechSeconds: number; vadMs: number }
  | {
      type: 'segments'
      jobId: number
      segments: Segment[]
      chunkIndex: number
      /** Seconds of audio processed so far (including skipped silence). */
      audioDone: number
    }
  | { type: 'language'; jobId: number; code: string }
  | { type: 'done'; jobId: number; cancelled: boolean }
  | { type: 'error'; message: string; jobId?: number }
