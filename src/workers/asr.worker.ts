/// <reference lib="webworker" />
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import { SAMPLE_RATE } from '../lib/audio'
import { detectLanguage } from '../lib/language'
import { dropRepeats, toSegments, type RawChunk } from '../lib/segments'
import type { ModelChoice } from '../lib/models'
import type { FromWorker, ToWorker } from './protocol'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

// Serve ONNX Runtime from our own origin (bundled by Vite), never a CDN.
env.backends.onnx.wasm!.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
env.allowLocalModels = false

let asr: AutomaticSpeechRecognitionPipeline | null = null
let loadedKey = ''
const cancelled = new Set<number>()

const post = (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer)

async function load(model: ModelChoice) {
  const key = `${model.repo}|${model.device}|${JSON.stringify(model.dtype)}`
  if (asr && loadedKey === key) {
    post({ type: 'ready', device: model.device, loadMs: 0 })
    return
  }
  await asr?.dispose()
  asr = null
  const t0 = performance.now()
  // progress_total's own total also counts files for other dtypes that are
  // never fetched (e.g. a 2.5 GB fp32 encoder), so sum only the files we load.
  const fetching = new Set<string>()
  asr = (await pipeline('automatic-speech-recognition', model.repo, {
    device: model.device,
    dtype: model.dtype as never,
    progress_callback: (p) => {
      if (p.status === 'initiate') fetching.add(p.file)
      else if (p.status === 'progress_total') {
        let loaded = 0
        let total = 0
        for (const [file, f] of Object.entries(p.files)) {
          if (!fetching.has(file)) continue
          loaded += f.loaded
          total += f.total
        }
        post({ type: 'download', loaded, total })
      }
    },
  })) as AutomaticSpeechRecognitionPipeline
  loadedKey = key
  post({ type: 'ready', device: model.device, loadMs: performance.now() - t0 })
}

async function transcribe(msg: Extract<ToWorker, { type: 'transcribe' }>) {
  if (!asr) throw new Error('Model not loaded')
  const { jobId, audio, chunks } = msg
  let { language } = msg
  let last = msg.lastSegment

  if (language === 'auto') {
    // Detect once from the first chunk with speech, then keep it for the whole
    // file so the transcript doesn't flip languages mid-way.
    const first = chunks.slice(msg.fromChunk).find((c) => !c.silent)
    const code = first ? await detectLanguage(asr, audio.subarray(first.start, first.end)) : null
    language = code ?? 'en'
    post({ type: 'language', jobId, code: language })
  }

  for (let i = msg.fromChunk; i < chunks.length; i++) {
    if (cancelled.has(jobId)) {
      cancelled.delete(jobId)
      post({ type: 'done', jobId, cancelled: true })
      return
    }
    const c = chunks[i]
    const offset = c.start / SAMPLE_RATE
    const end = c.end / SAMPLE_RATE
    let segments: ReturnType<typeof toSegments> = []
    if (!c.silent) {
      const out = await asr(audio.subarray(c.start, c.end), {
        return_timestamps: true,
        task: 'transcribe',
        language,
      })
      const result = Array.isArray(out) ? out[0] : out
      const raw = (result.chunks ?? [{ timestamp: [0, null], text: result.text }]) as RawChunk[]
      segments = dropRepeats(toSegments(raw, offset, end), last)
      if (segments.length) last = segments[segments.length - 1]
    }
    post({ type: 'segments', jobId, segments, chunkIndex: i, audioDone: end })
  }
  post({ type: 'done', jobId, cancelled: false })
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  try {
    if (msg.type === 'load') await load(msg.model)
    else if (msg.type === 'transcribe') await transcribe(msg)
    else if (msg.type === 'cancel') cancelled.add(msg.jobId)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    post({ type: 'error', message, jobId: msg.type === 'transcribe' ? msg.jobId : undefined })
  }
}
