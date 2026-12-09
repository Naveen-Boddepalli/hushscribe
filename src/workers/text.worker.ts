/// <reference lib="webworker" />
// Sentence embeddings for chapters and the small local model that writes
// summaries (see src/lib/summarize.ts). Each model stays loaded after use.
import { env, pipeline, type FeatureExtractionPipeline, type TextGenerationPipeline } from '@huggingface/transformers'
import type { TextFromWorker, TextToWorker } from '../lib/summarize'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

// Serve ONNX Runtime from our own origin (bundled by Vite), never a CDN.
env.backends.onnx.wasm!.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
env.allowLocalModels = false

const cancelled = new Set<number>()
let embedder: { repo: string; pipe: FeatureExtractionPipeline } | null = null
let writer: { repo: string; pipe: TextGenerationPipeline } | null = null

const post = (msg: TextFromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer)

/** Progress over the files this model actually fetches (see asr.worker.ts). */
function progress(jobId: number, repo: string) {
  const fetching = new Set<string>()
  return (p: { status: string; file?: string; files?: Record<string, { loaded: number; total: number }> }) => {
    if (p.status === 'initiate' && p.file) fetching.add(p.file)
    else if (p.status === 'progress_total' && p.files) {
      let loaded = 0
      let total = 0
      for (const [file, f] of Object.entries(p.files)) {
        if (!fetching.has(file)) continue
        loaded += f.loaded
        total += f.total
      }
      post({ type: 'download', jobId, repo, loaded, total })
    }
  }
}

async function embed(jobId: number, repo: string, texts: string[]) {
  if (embedder?.repo !== repo) {
    await embedder?.pipe.dispose()
    embedder = null
    const pipe = (await pipeline('feature-extraction', repo, { device: 'wasm', dtype: 'q8', progress_callback: progress(jobId, repo) as never })) as FeatureExtractionPipeline
    embedder = { repo, pipe }
  }
  const parts: Float32Array[] = []
  let dims = 0
  for (let i = 0; i < texts.length; i += 32) {
    if (cancelled.has(jobId)) return
    const out = await embedder.pipe(texts.slice(i, i + 32), { pooling: 'mean', normalize: true })
    dims = out.dims[1]
    parts.push(out.data as Float32Array)
  }
  const data = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    data.set(p, at)
    at += p.length
  }
  post({ type: 'embedded', jobId, dims, data }, [data.buffer])
}

async function generate(jobId: number, repo: string, dtype: string, prompts: { system: string; user: string; maxTokens: number }[]) {
  if (writer?.repo !== repo) {
    await writer?.pipe.dispose()
    writer = null
    const pipe = (await pipeline('text-generation', repo, { device: 'webgpu', dtype: dtype as never, progress_callback: progress(jobId, repo) as never })) as TextGenerationPipeline
    writer = { repo, pipe }
  }
  const texts: string[] = []
  for (const p of prompts) {
    if (cancelled.has(jobId)) return
    const messages = [
      { role: 'system', content: p.system },
      { role: 'user', content: p.user },
    ]
    const out = (await writer.pipe(messages, { max_new_tokens: p.maxTokens, do_sample: false, repetition_penalty: 1.1 })) as { generated_text: { role: string; content: string }[] }[]
    texts.push(out[0]?.generated_text.at(-1)?.content ?? '')
  }
  post({ type: 'generated', jobId, texts })
}

self.onmessage = (e: MessageEvent<TextToWorker>) => {
  const m = e.data
  if (m.type === 'cancel') {
    cancelled.add(m.jobId)
    return
  }
  const run = m.type === 'embed' ? embed(m.jobId, m.repo, m.texts) : generate(m.jobId, m.repo, m.dtype, m.prompts)
  void run
    .catch((err) => post({ type: 'error', jobId: m.jobId, message: err instanceof Error ? err.message : String(err) }))
    .finally(() => cancelled.delete(m.jobId))
}
