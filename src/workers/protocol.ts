import type { Chunk } from '../lib/chunk'
import type { Segment } from '../lib/types'
import type { ModelChoice } from '../lib/models'

export type ToWorker =
  | { type: 'load'; model: ModelChoice }
  | {
      type: 'transcribe'
      jobId: number
      audio: Float32Array
      chunks: Chunk[]
      /** Index of the first chunk to process (resume support). */
      fromChunk: number
      language: string
      lastSegment?: Segment
    }
  | { type: 'cancel'; jobId: number }

export type FromWorker =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready'; device: string; loadMs: number }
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
