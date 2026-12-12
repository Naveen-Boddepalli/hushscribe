import { Tensor, type PreTrainedModel, type Processor } from '@huggingface/transformers'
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
} from './diarize'

export const SEG_REPO = 'onnx-community/pyannote-segmentation-3.0'
export const EMB_REPO = 'onnx-community/wespeaker-voxceleb-resnet34-LM'

export async function inferSpeakers(
  audio: Float32Array,
  speakers: number | undefined,
  models: { seg: PreTrainedModel; emb: PreTrainedModel; embProc: Processor },
  isCancelled: () => boolean,
  progress: (stage: 'segment' | 'embed', fraction: number) => void,
) {
  const { seg, emb, embProc } = models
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
    const { logits } = (await seg({ input_values: new Tensor('float32', input, [group.length, 1, WINDOW]) })) as { logits: Tensor }
    const [, frames, classes] = logits.dims
    const data = logits.data as Float32Array
    for (let b = 0; b < group.length; b++) acts.push(decodeWindow(data.subarray(b * frames * classes, (b + 1) * frames * classes), frames))
    progress('segment', Math.min(1, (i + BATCH) / starts.length))
  }
  const segmentMs = performance.now() - t0

  // 2. A voice print for each local speaker.
  t0 = performance.now()
  const locals: LocalSpeaker[] = acts.flatMap((a, w) => localSpeakers(w, a))
  const vectors: Float32Array[] = []
  for (let i = 0; i < locals.length; i++) {
    if (isCancelled()) return null
    const clip = speakerAudio(audio, starts[locals[i].window], locals[i])
    const inputs = await embProc(clip)
    const out = (await emb(inputs)) as Record<string, Tensor>
    const t = out.last_hidden_state ?? out.embeddings ?? Object.values(out)[0]
    vectors.push(normalize(new Float32Array(t.data as Float32Array)))
    if (i % 4 === 0) progress('embed', (i + 1) / locals.length)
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
