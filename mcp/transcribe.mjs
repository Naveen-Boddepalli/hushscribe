import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { decode, mediaPath } from './media.mjs'
import wavefile from 'wavefile'
import { chunkAudio } from '../src/lib/chunk.ts'
import { modelFor } from '../src/lib/models.ts'
import { spreadWords } from '../src/lib/spread.ts'
import { DEFAULT_RULES } from '../src/lib/types.ts'
import { groupWords, wordsFromChunks } from '../src/lib/words.ts'

const rate = 16000
let recognizer

async function loadModel(download) {
  const { env, pipeline } = await import('@huggingface/transformers')
  env.allowRemoteModels = download
  if (process.env.HUSHSCRIBE_CACHE) env.cacheDir = process.env.HUSHSCRIBE_CACHE
  const { repo, dtype } = modelFor('instant', { webgpu: false, shaderF16: false, memoryGb: null })
  return pipeline('automatic-speech-recognition', repo, { device: 'cpu', dtype })
}

export async function prepareModel() {
  const model = await loadModel(true)
  await model.dispose()
}

export async function readAudio(root, file, signal) {
  const path = await mediaPath(root, file)
  if (!path.toLowerCase().endsWith('.wav')) return decode(path, signal)
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > 64 * 1024 * 1024) throw new Error('Expected a regular WAV file up to 64 MiB.')
    const wav = new wavefile.WaveFile(await handle.readFile())
    const { audioFormat, numChannels, sampleRate } = wav.fmt
    if (audioFormat !== 1 || ![1, 2].includes(numChannels) || sampleRate < 8000 || sampleRate > 96000) {
      throw new Error('Expected mono or stereo PCM WAV at 8–96 kHz.')
    }
    wav.toBitDepth('32f')
    if (sampleRate !== rate) wav.toSampleRate(rate)
    const samples = wav.getSamples(false, Float32Array)
    if (numChannels === 1) return samples
    const [left, right] = samples
    for (let i = 0; i < left.length; i++) left[i] = (left[i] + right[i]) / 2
    return left
  } finally {
    await handle.close()
  }
}

export async function transcribe(root, file, signal) {
  const audio = await readAudio(root, file, signal)
  const segments = []
  for (const { start, end, silent } of chunkAudio(audio, { sampleRate: rate, minSeconds: 3, maxSeconds: 12 })) {
    signal.throwIfAborted()
    if (silent) continue
    recognizer ??= await loadModel(false).catch(error => {
      throw new Error('Could not load Moonshine offline. Run the model setup first. ' + error.message)
    })
    const length = (end - start) / rate
    const result = await recognizer(audio.subarray(start, end), { max_new_tokens: Math.ceil(length * 6.5) + 4 })
    const raw = spreadWords(result.text, [], length)
    const words = wordsFromChunks(raw, start / rate, end / rate)
    for (const { start, end, text } of groupWords(words, DEFAULT_RULES)) segments.push({ start, end, text })
  }
  return segments
}
