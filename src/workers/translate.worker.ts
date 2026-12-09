/// <reference lib="webworker" />
// Opus-MT translation (see src/lib/translate.ts). Runs each model of the route
// in turn over every line, in small batches, and keeps the last model loaded so
// translating again into the same language starts at once.
import { env, pipeline, type TranslationPipeline } from '@huggingface/transformers'
import type { OpusModel, TranslateFromWorker, TranslateToWorker } from '../lib/translate'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

// Serve ONNX Runtime from our own origin (bundled by Vite), never a CDN.
env.backends.onnx.wasm!.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
env.allowLocalModels = false

const BATCH = 8
const cancelled = new Set<number>()
let loaded: { repo: string; pipe: TranslationPipeline } | null = null

const post = (msg: TranslateFromWorker) => self.postMessage(msg)

async function load(jobId: number, repo: string): Promise<TranslationPipeline> {
  if (loaded?.repo === repo) return loaded.pipe
  await loaded?.pipe.dispose()
  loaded = null
  // Sum only the files this model fetches (see the same note in asr.worker.ts).
  const fetching = new Set<string>()
  const pipe = (await pipeline('translation', repo, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => {
      if (p.status === 'initiate') fetching.add(p.file)
      else if (p.status === 'progress_total') {
        let done = 0
        let total = 0
        for (const [file, f] of Object.entries(p.files)) {
          if (!fetching.has(file)) continue
          done += f.loaded
          total += f.total
        }
        post({ type: 'download', jobId, loaded: done, total })
      }
    },
  })) as TranslationPipeline
  loaded = { repo, pipe }
  return pipe
}

async function translate(jobId: number, models: OpusModel[], input: string[]) {
  let texts = input
  for (let step = 0; step < models.length; step++) {
    const { repo, prefix = '' } = models[step]
    const pipe = await load(jobId, repo)
    const out = texts.slice()
    // Only lines with words go through the model.
    const todo = texts.flatMap((t, i) => (t.trim() ? [i] : []))
    for (let b = 0; b < todo.length; b += BATCH) {
      if (cancelled.has(jobId)) return
      const idx = todo.slice(b, b + BATCH)
      const result = (await pipe(idx.map((i) => prefix + texts[i].trim()), { max_new_tokens: 256 })) as { translation_text: string }[]
      idx.forEach((i, k) => (out[i] = result[k]?.translation_text ?? ''))
      const fraction = (step + Math.min(b + BATCH, todo.length) / Math.max(todo.length, 1)) / models.length
      post({ type: 'progress', jobId, fraction })
    }
    texts = out
  }
  post({ type: 'done', jobId, texts })
}

self.onmessage = (e: MessageEvent<TranslateToWorker>) => {
  const m = e.data
  if (m.type === 'cancel') {
    cancelled.add(m.jobId)
    return
  }
  void translate(m.jobId, m.models, m.texts)
    .catch((err) => post({ type: 'error', jobId: m.jobId, message: err instanceof Error ? err.message : String(err) }))
    .finally(() => cancelled.delete(m.jobId))
}
