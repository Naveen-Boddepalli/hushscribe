import type { DiarizeStats, FromDiarizer, ToDiarizer } from '../workers/diarize.worker'

export type { DiarizeStats }

export interface DiarizeResult {
  /** Per-speaker activity on the diarization frame grid (see lib/diarize). */
  activity: Float32Array[]
  speakers: number
  stats: DiarizeStats
}

interface Options {
  audio: Float32Array
  /** Exact number of speakers; omit to detect it. */
  speakers?: number
  onDownload?: (loaded: number, total: number) => void
  onProgress?: (stage: 'segment' | 'embed', fraction: number) => void
}

/** Promise wrapper around the diarization worker, created on first use. */
export class Diarizer {
  private worker: Worker | null = null
  private jobId = 0

  private get w(): Worker {
    this.worker ??= new Worker(new URL('../workers/diarize.worker.ts', import.meta.url), { type: 'module' })
    return this.worker
  }

  /** Resolves with null if cancelled. */
  run(opts: Options): Promise<DiarizeResult | null> {
    const jobId = ++this.jobId
    const w = this.w
    return new Promise((resolve, reject) => {
      w.onerror = (e) => reject(new Error(e.message || 'The speaker worker crashed'))
      w.onmessage = (e: MessageEvent<FromDiarizer>) => {
        const m = e.data
        if (m.jobId !== jobId) return
        if (m.type === 'download') opts.onDownload?.(m.loaded, m.total)
        else if (m.type === 'progress') opts.onProgress?.(m.stage, m.fraction)
        else if (m.type === 'result') resolve({ activity: m.activity, speakers: m.speakers, stats: m.stats })
        else if (m.type === 'done') resolve(null)
        else if (m.type === 'error') reject(new Error(m.message))
      }
      const msg: ToDiarizer = { type: 'diarize', jobId, audio: opts.audio, speakers: opts.speakers }
      w.postMessage(msg)
    })
  }

  cancel() {
    this.worker?.postMessage({ type: 'cancel', jobId: this.jobId } satisfies ToDiarizer)
  }
}
