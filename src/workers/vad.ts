import { AutoModel, Tensor, type PreTrainedModel } from '@huggingface/transformers'
import { VAD_WINDOW } from '../lib/vad'

/** Silero v5 expects the last 64 samples of the previous window as context. */
const CONTEXT = 64
const REPO = 'onnx-community/silero-vad'
const STREAMS = 16

let model: PreTrainedModel | null = null

type Silero = (x: { input: Tensor; sr: Tensor; state: Tensor }) => Promise<{ output: Tensor; stateN: Tensor }>

/**
 * Speech probability for every 512-sample window of 16 kHz audio.
 * The model is ~2 MB and runs on WASM; Transformers.js caches it like Whisper.
 */
export async function speechProbabilities(
  audio: Float32Array,
  onProgress: (fraction: number) => void,
  isCancelled: () => boolean,
): Promise<Float32Array | null> {
  model ??= await AutoModel.from_pretrained(REPO, {
    config: { model_type: 'custom' } as never,
    dtype: 'fp32',
    device: 'wasm',
  })
  const run = model as unknown as Silero
  const n = Math.ceil(audio.length / VAD_WINDOW)
  const probs = new Float32Array(n)
  // ONNX Runtime's per-call overhead dominates for a model this small, so run
  // STREAMS contiguous slices of the file side by side as one batch. Each slice
  // keeps its own state; resetting it at slice boundaries costs nothing useful.
  const streams = Math.max(1, Math.min(STREAMS, Math.floor(n / 64)))
  const steps = Math.ceil(n / streams)
  const width = CONTEXT + VAD_WINDOW
  const sr = new Tensor('int64', BigInt64Array.from([16000n]), [])
  let state = new Tensor('float32', new Float32Array(2 * streams * 128), [2, streams, 128])
  const buf = new Float32Array(streams * width)

  for (let j = 0; j < steps; j++) {
    for (let b = 0; b < streams; b++) {
      const row = b * width
      // Carry the previous window's tail over as context.
      buf.copyWithin(row, row + VAD_WINDOW, row + width)
      const start = (b * steps + j) * VAD_WINDOW
      const win = audio.subarray(Math.min(start, audio.length), start + VAD_WINDOW)
      buf.set(win, row + CONTEXT)
      if (win.length < VAD_WINDOW) buf.fill(0, row + CONTEXT + win.length, row + width)
    }
    const input = new Tensor('float32', buf.slice(), [streams, width])
    const { output, stateN } = await run({ input, sr, state })
    const out = output.data as Float32Array
    for (let b = 0; b < streams; b++) {
      const i = b * steps + j
      if (i < n) probs[i] = out[b]
    }
    state = stateN

    if (j % 200 === 199) {
      if (isCancelled()) return null
      onProgress(j / steps)
    }
  }
  onProgress(1)
  return probs
}
