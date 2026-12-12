import { SEG_REPO, EMB_REPO, inferSpeakers } from '../src/lib/speakerInference.ts'
import { assignSpeakers } from '../src/lib/diarize.ts'
import { readAudio } from './transcribe.mjs'

let models

export async function loadSpeakers(download) {
  const { AutoModel, AutoModelForAudioFrameClassification, AutoProcessor, env } = await import('@huggingface/transformers')
  env.allowRemoteModels = download
  if (process.env.HUSHSCRIBE_CACHE) env.cacheDir = process.env.HUSHSCRIBE_CACHE
  const options = { device: 'cpu', dtype: 'fp32' }
  const seg = await AutoModelForAudioFrameClassification.from_pretrained(SEG_REPO, options)
  const emb = await AutoModel.from_pretrained(EMB_REPO, options)
  const embProc = await AutoProcessor.from_pretrained(EMB_REPO)
  return { seg, emb, embProc }
}

export async function findSpeakers(root, { file, segments, speakers }, signal) {
  const audio = await readAudio(root, file, signal)
  models ??= await loadSpeakers(false).catch(error => {
    throw new Error('Run --prepare-speakers first. ' + error.message)
  })
  const result = await inferSpeakers(audio, speakers, models, () => signal.aborted, () => {})
  signal.throwIfAborted()
  return { speakers: result.speakers, segments: assignSpeakers(segments, result.activity) }
}
