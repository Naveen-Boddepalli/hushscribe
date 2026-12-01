/// <reference lib="webworker" />
import { AutoModel, AutoModelForAudioFrameClassification, AutoProcessor, Tensor, env, type PreTrainedModel, type Processor } from '@huggingface/transformers'
import {
  WINDOW,
  aggregate,
  cluster,
  decodeWindow,
  localSpeakers,
  normalize,
  speakerAudio,
  windowStarts,
  type LocalSpeaker,
} from '../lib/diarize'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

env.backends.onnx.wasm!.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
env.allowLocalModels = false

const SEG_REPO = 'onnx-community/pyannote-segmentation-3.0'
const EMB_REPO = 'onnx-community/wespeaker-voxceleb-resnet34-LM'

export type ToDiarizer = { type: 'diarize'; jobId: number; audio: Float32Array; speakers?: number } | { type: 'cancel'; jobId: number }

export type FromDiarizer =
  | { type: 'download'; jobId: number; loaded: number; total: number }
  | { type: 'progress'; jobId: number; stage: 'segment' | 'embed'; fraction: number }
  | { type: 'result'; jobId: number; activity: Float32Array[]; speakers: number; stats: DiarizeStats }
  | { type: 'done'; jobId: number; cancelled: true }
  | { type: 'error'; jobId: number; message: string }

export interface DiarizeStats {
  windows: number
  embeddings: number
  segmentMs: number
  embedMs: number
  clusterMs: number
}

let seg: PreTrainedModel | null = null
let emb: PreTrainedModel | null = null
let embProc: Processor | null = null
const cancelled = new Set<number>()
const post = (m: FromDiarizer, transfer: Transferable[] = []) => self.postMessage(m, transfer)

async function load(jobId: number) {
  if (seg && emb && embProc) return
  const files = new Map<string, { loaded: number; total: number }>()
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== 'progress' || !p.file) return
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 })
    let loaded = 0
    let total = 0
    for (const f of files.values()) {
      loaded += f.loaded
      total += f.total
    }
    post({ type: 'download', jobId, loaded, total })
  }
  const opts = (device: string) => ({ device, dtype: 'fp32', progress_callback }) as never
  // The voice-print model is ~4× faster on WebGPU; the segmentation model is tiny.
  const gpu = !!(await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null))
  const loadEmb = () =>
    AutoModel.from_pretrained(EMB_REPO, opts(gpu ? 'webgpu' : 'wasm')).catch((err) => {
      if (!gpu) throw err
      console.warn('Speaker model on WebGPU failed, using WASM', err)
      return AutoModel.from_pretrained(EMB_REPO, opts('wasm'))
    })
  ;[seg, emb, embProc] = await Promise.all([
    AutoModelForAudioFrameClassification.from_pretrained(SEG_REPO, opts('wasm')),
    loadEmb(),
    AutoProcessor.from_pretrained(EMB_REPO, {}),
  ])
}

async function diarize(jobId: number, audio: Float32Array, speakers?: number) {
  await load(jobId)
  const isCancelled = () => cancelled.has(jobId)
  const starts = windowStarts(audio.length)

  // 1. Local speakers in each 10 s window, a few windows per model call.
  let t0 = performance.now()
  const acts: Uint8Array[][] = []
  const BATCH = 8
  for (let i = 0; i < starts.length; i += BATCH) {
    if (isCancelled()) return null
    const group = starts.slice(i, i + BATCH)
    const input = new Float32Array(group.length * WINDOW)
    group.forEach((s, b) => input.set(audio.subarray(s, Math.min(audio.length, s + WINDOW)), b * WINDOW))
    const { logits } = (await seg!({ input_values: new Tensor('float32', input, [group.length, 1, WINDOW]) })) as { logits: Tensor }
    const [, frames, classes] = logits.dims
    const data = logits.data as Float32Array
    for (let b = 0; b < group.length; b++) acts.push(decodeWindow(data.subarray(b * frames * classes, (b + 1) * frames * classes), frames))
    post({ type: 'progress', jobId, stage: 'segment', fraction: Math.min(1, (i + BATCH) / starts.length) })
  }
  const segmentMs = performance.now() - t0

  // 2. A voice print for each local speaker.
  t0 = performance.now()
  const locals: LocalSpeaker[] = acts.flatMap((a, w) => localSpeakers(w, a))
  const vectors: Float32Array[] = []
  for (let i = 0; i < locals.length; i++) {
    if (isCancelled()) return null
    const clip = speakerAudio(audio, starts[locals[i].window], locals[i])
    const inputs = await embProc!(clip)
    const out = (await emb!(inputs)) as Record<string, Tensor>
    const t = out.last_hidden_state ?? out.embeddings ?? Object.values(out)[0]
    vectors.push(normalize(new Float32Array(t.data as Float32Array)))
    if (i % 4 === 0) post({ type: 'progress', jobId, stage: 'embed', fraction: (i + 1) / locals.length })
  }
  const embedMs = performance.now() - t0

  // 3. Link local speakers across windows.
  t0 = performance.now()
  const labels = cluster(vectors, locals.map((l) => l.window), { speakers, weights: locals.map((l) => l.seconds) })
  const count = labels.length ? Math.max(...labels) + 1 : 0
  const activity = aggregate(audio.length, starts, acts, locals, labels, count)
  const clusterMs = performance.now() - t0
  return { activity, speakers: count, stats: { windows: starts.length, embeddings: locals.length, segmentMs, embedMs, clusterMs } }
}

self.onmessage = async (e: MessageEvent<ToDiarizer>) => {
  const msg = e.data
  if (msg.type === 'cancel') {
    cancelled.add(msg.jobId)
    return
  }
  try {
    const r = await diarize(msg.jobId, msg.audio, msg.speakers)
    if (!r) post({ type: 'done', jobId: msg.jobId, cancelled: true })
    else post({ type: 'result', jobId: msg.jobId, ...r }, r.activity.map((a) => a.buffer))
  } catch (err) {
    console.error(err)
    post({ type: 'error', jobId: msg.jobId, message: err instanceof Error ? err.message : String(err) })
  } finally {
    cancelled.delete(msg.jobId)
  }
}
