import type { ModelChoice } from './models'
import type { Segment, SubtitleRules } from './types'
import type { ChunkMethod, FromWorker, ToWorker } from '../workers/protocol'

interface RunOptions {
  audio: Float32Array
  fromSeconds: number
  language: string
  task?: 'transcribe' | 'translate'
  vocabulary?: string
  lastSegment?: Segment
  rules: SubtitleRules
  onSegments: (segments: Segment[], audioDone: number, chunkIndex: number) => void
  onLanguage?: (code: string) => void
  onVad?: (progress: number) => void
  onChunks?: (info: { method: ChunkMethod; count: number; speechSeconds: number; vadMs: number }) => void
}

/** Thin promise wrapper around the ASR worker. One job at a time. */
export class Transcriber {
  private worker: Worker | null = null
  private jobId = 0
  private onMessage: ((m: FromWorker) => void) | null = null
  private onFail: ((e: Error) => void) | null = null

  private get w(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/asr.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.onMessage?.(e.data)
      this.worker.onerror = (e) => this.onFail?.(new Error(e.message || 'The transcription worker crashed'))
    }
    return this.worker
  }

  private send(msg: ToWorker, transfer: Transferable[] = []) {
    this.w.postMessage(msg, transfer)
  }

  load(model: ModelChoice, onDownload: (loaded: number, total: number) => void): Promise<number> {
    return new Promise((resolve, reject) => {
      this.onFail = reject
      this.onMessage = (m) => {
        if (m.type === 'download') onDownload(m.loaded, m.total)
        else if (m.type === 'ready') resolve(m.loadMs)
        else if (m.type === 'error') reject(new Error(m.message))
      }
      this.send({ type: 'load', model })
    })
  }

  run(opts: RunOptions): Promise<{ cancelled: boolean }> {
    const jobId = ++this.jobId
    return new Promise((resolve, reject) => {
      this.onFail = reject
      this.onMessage = (m) => {
        if ('jobId' in m && m.jobId !== jobId) return
        if (m.type === 'segments') opts.onSegments(m.segments, m.audioDone, m.chunkIndex)
        else if (m.type === 'language') opts.onLanguage?.(m.code)
        else if (m.type === 'vad') opts.onVad?.(m.progress)
        else if (m.type === 'chunks') opts.onChunks?.(m)
        else if (m.type === 'done') resolve({ cancelled: m.cancelled })
        else if (m.type === 'error') reject(new Error(m.message))
      }
      // Copy so the worker can own the buffer outright.
      const audio = new Float32Array(opts.audio)
      this.send(
        {
          type: 'transcribe',
          jobId,
          audio,
          fromSeconds: opts.fromSeconds,
          language: opts.language,
          task: opts.task ?? 'transcribe',
          vocabulary: opts.vocabulary,
          lastSegment: opts.lastSegment,
          rules: opts.rules,
        },
        [audio.buffer],
      )
    })
  }

  /** Stops after the chunk in progress finishes. */
  cancel() {
    this.worker?.postMessage({ type: 'cancel', jobId: this.jobId } satisfies ToWorker)
  }
}
