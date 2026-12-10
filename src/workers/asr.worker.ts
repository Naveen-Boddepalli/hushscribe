/// <reference lib="webworker" />
import { env, LogitsProcessor, LogitsProcessorList, pipeline, type AutomaticSpeechRecognitionPipeline, type Tensor } from '@huggingface/transformers'
import { wordConfidence } from '../lib/confidence'
import { SAMPLE_RATE } from '../lib/audio'
import { detectLanguage } from '../lib/language'
import { dropRepeats, type RawChunk } from '../lib/segments'
import { groupWords, wordsFromChunks } from '../lib/words'
import type { ModelChoice } from '../lib/models'
import { chunkAudio, type Chunk } from '../lib/chunk'
import { audibleCoverage, chunkBySpeech, speechRegions } from '../lib/vad'
import { spreadWords } from '../lib/spread'
import { speechProbabilities } from './vad'
import { parseVocabulary, promptText, promptTokens } from '../lib/vocabulary'
import type { ChunkMethod, FromWorker, ToWorker } from './protocol'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

declare const self: DedicatedWorkerGlobalScope

// Serve ONNX Runtime from our own origin (bundled by Vite), never a CDN.
env.backends.onnx.wasm!.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
env.allowLocalModels = false

let asr: AutomaticSpeechRecognitionPipeline | null = null
let loadedKey = ''
let family: ModelChoice['family'] = 'whisper'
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
  family = model.family ?? 'whisper'
  post({ type: 'ready', device: model.device, loadMs: performance.now() - t0 })
}

/**
 * Records how likely Whisper thought each token it chose was. Decoding is
 * greedy, so the chosen token is the top one; its probability is taken over
 * text tokens only, before the timestamp rules run, as openai-whisper does.
 * Each step sees the token chosen at the step before, so the scores are kept
 * one step.
 */
class TokenProbabilities extends LogitsProcessor {
  readonly chosen: { token: number; p: number }[] = []
  private textTokens: number
  private special: ReadonlySet<number>
  private prev: { lse: number; row: Float32Array; length: number } | null = null
  /** Ids from textTokens up are not text (Whisper's timestamps); nor are the special ones. */
  constructor(textTokens: number, special: ReadonlySet<number> = new Set()) {
    super()
    this.textTokens = textTokens
    this.special = special
  }
  _call(inputIds: bigint[][], logits: Tensor) {
    const ids = inputIds[0]
    if (this.prev && ids.length === this.prev.length + 1) {
      const t = Number(ids[ids.length - 1])
      if (t < this.prev.row.length && !this.special.has(t)) this.chosen.push({ token: t, p: Math.exp(this.prev.row[t] - this.prev.lse) })
    }
    const all = (logits as unknown as Tensor[])[0].data as Float32Array
    const row = all.slice(0, Math.min(this.textTokens, all.length))
    let max = -Infinity
    for (let i = 0; i < row.length; i++) if (row[i] > max) max = row[i]
    let sum = 0
    for (let i = 0; i < row.length; i++) sum += Math.exp(row[i] - max)
    this.prev = { lse: max + Math.log(sum), row, length: ids.length }
    return logits
  }
}

/** Fill in each word's confidence from the tokens Whisper chose. */
function addConfidence(raw: RawChunk[], chosen: { token: number; p: number }[]) {
  if (!asr || !chosen.length) return
  const tok = asr.tokenizer
  const ids = chosen.map((c) => c.token)
  const decode = (n: number) => tok.decode(ids.slice(0, n), { skip_special_tokens: true }) as string
  const tokens = chosen.map((c, i) => ({ end: decode(i + 1).length, p: c.p }))
  const scores = wordConfidence(raw, decode(ids.length), tokens)
  raw.forEach((r, i) => {
    if (scores[i] !== undefined) r.confidence = scores[i]
  })
}

/** A recorder for the loaded model: Whisper's text tokens, or Moonshine's whole vocabulary less its special tokens. */
function newProbabilities(): TokenProbabilities {
  if (family === 'moonshine') return new TokenProbabilities(Infinity, new Set((asr!.tokenizer as unknown as { all_special_ids: number[] }).all_special_ids))
  return new TokenProbabilities(endOfText())
}

/** Id of the end-of-text token: every id below it is text. */
function endOfText(): number {
  const config = asr!.model.generation_config as unknown as { eos_token_id?: number | number[] }
  const eos = Array.isArray(config.eos_token_id) ? config.eos_token_id[0] : config.eos_token_id
  return eos ?? 50257
}

/** Below this share of audible audio covered by Silero, treat the file as music. */
const MIN_SPEECH_COVERAGE = 0.3
/** Too little sound to judge (a short clip, mostly silence): trust Silero. */
const MIN_AUDIBLE_SECONDS = 5

/**
 * Find speech with Silero VAD; fall back to the energy splitter if it fails
 * or misses most of the audible audio.
 */
async function planChunks(jobId: number, audio: Float32Array): Promise<{ chunks: Chunk[]; probs: Float32Array | null } | null> {
  const t0 = performance.now()
  let chunks: Chunk[]
  let probs: Float32Array | null = null
  // Moonshine has no timestamps: phrase-sized chunks keep its word times close.
  const sizes = family === 'moonshine' ? { maxSeconds: 12, minSeconds: 3, breakSeconds: 0.6 } : {}
  let method: ChunkMethod = 'silero'
  try {
    probs = await speechProbabilities(
      audio,
      (progress) => post({ type: 'vad', jobId, progress }),
      () => cancelled.has(jobId),
    )
    if (!probs) return null
    // Music or singing: Silero hears little speech in a lot of sound, so send
    // everything audible instead of dropping most of the file.
    const silero = chunkBySpeech(probs, audio.length, { sampleRate: SAMPLE_RATE })
    const { audibleSeconds, coverage } = audibleCoverage(audio, silero, { sampleRate: SAMPLE_RATE })
    if (audibleSeconds >= MIN_AUDIBLE_SECONDS && coverage < MIN_SPEECH_COVERAGE) {
      console.info(`Silero found speech in ${Math.round(coverage * 100)}% of ${audibleSeconds.toFixed(1)} s of sound (music?), using energy-based chunking`)
      method = 'energy'
      chunks = chunkAudio(audio, { sampleRate: SAMPLE_RATE, ...sizes }).filter((c) => !c.silent)
      probs = null
    } else {
      // Otherwise keep Silero's speech, carried on through held sung notes.
      chunks = chunkBySpeech(probs, audio.length, { sampleRate: SAMPLE_RATE, ...sizes }, audio)
    }
  } catch (err) {
    console.warn('Silero VAD unavailable, using energy-based chunking', err)
    method = 'energy'
    chunks = chunkAudio(audio, { sampleRate: SAMPLE_RATE, ...sizes }).filter((c) => !c.silent)
    probs = null
  }
  const speechSeconds = chunks.reduce((s, c) => s + c.end - c.start, 0) / SAMPLE_RATE
  post({ type: 'chunks', jobId, method, count: chunks.length, speechSeconds, vadMs: performance.now() - t0 })
  return { chunks, probs }
}

/** Decoder start tokens carrying the user's vocabulary, or undefined for none. */
function vocabularyPrompt(vocabulary: string | undefined, language: string, task: 'transcribe' | 'translate'): number[] | undefined {
  const words = parseVocabulary(vocabulary ?? '')
  if (!asr || !words.length) return undefined
  const config = asr.model.generation_config as unknown as {
    decoder_start_token_id: number
    lang_to_id?: Record<string, number>
    task_to_id?: Record<string, number>
  }
  const tok = asr.tokenizer
  // Added (special) tokens may live outside the main vocabulary; encoding the token text finds those.
  const special = (t: string) => {
    const id = tok.convert_tokens_to_ids(t) as number | undefined
    if (id !== undefined && id !== null) return id
    const ids = tok.encode(t, { add_special_tokens: false })
    return ids.length === 1 ? ids[0] : undefined
  }
  const startOfPrev = special('<|startofprev|>')
  const lang = config.lang_to_id?.[`<|${language}|>`]
  const taskId = config.task_to_id?.[task]
  if (startOfPrev === undefined || lang === undefined || taskId === undefined) return undefined
  const prompt = tok.encode(promptText(words), { add_special_tokens: false })
  return promptTokens(prompt, { startOfPrev, startOfTranscript: config.decoder_start_token_id, language: lang, task: taskId })
}

async function transcribe(msg: Extract<ToWorker, { type: 'transcribe' }>) {
  if (!asr) throw new Error('Model not loaded')
  const { jobId, audio } = msg
  let { language } = msg
  let last = msg.lastSegment
  const finish = (wasCancelled: boolean) => {
    cancelled.delete(jobId)
    post({ type: 'done', jobId, cancelled: wasCancelled })
  }

  const plan = await planChunks(jobId, audio)
  if (!plan) return finish(true)
  const planned = plan.chunks
  // Where Silero heard speech, finely, for placing Moonshine's words.
  const speech = family === 'moonshine' && plan.probs ? speechRegions(plan.probs, audio.length, { sampleRate: SAMPLE_RATE, padSeconds: 0.08, minSilenceSeconds: 0.2 }) : []
  // Resume: drop chunks already done, trim one that straddles the resume point.
  const from = Math.round(msg.fromSeconds * SAMPLE_RATE)
  const chunks = planned
    .filter((c) => c.end > from + 160)
    .map((c) => (c.start < from ? { ...c, start: from } : c))

  if (family === 'moonshine') {
    // English only (the app picks Whisper for anything else).
    if (language !== 'en') post({ type: 'language', jobId, code: 'en' })
    language = 'en'
  } else if (language === 'auto') {
    // Detect once from the first speech chunk, then keep it for the whole
    // file so the transcript doesn't flip languages mid-way.
    const first = chunks[0]
    const code = first ? await detectLanguage(asr, audio.subarray(first.start, first.end)) : null
    language = code ?? 'en'
    post({ type: 'language', jobId, code: language })
  }

  const prompt = family === 'whisper' ? vocabularyPrompt(msg.vocabulary, language, msg.task) : undefined

  for (let i = 0; i < chunks.length; i++) {
    if (cancelled.has(jobId)) return finish(true)
    const c = chunks[i]
    const offset = c.start / SAMPLE_RATE
    const end = c.end / SAMPLE_RATE
    const probabilities = newProbabilities()
    const processors = new LogitsProcessorList()
    processors.push(probabilities)
    let raw: RawChunk[]
    if (family === 'moonshine') {
      const length = end - offset
      const out = await asr(audio.subarray(c.start, c.end), {
        // About 6.5 tokens a second of speech is plenty; the cap stops a loop on noise.
        max_new_tokens: Math.ceil(length * 6.5) + 4,
        logits_processor: processors,
      } as never)
      const text = (Array.isArray(out) ? out[0] : out).text as string
      const inChunk = speech
        .filter(([s, e]) => e > c.start && s < c.end)
        .map(([s, e]) => [Math.max(s, c.start) / SAMPLE_RATE - offset, Math.min(e, c.end) / SAMPLE_RATE - offset] as [number, number])
      raw = spreadWords(text, inChunk, length)
    } else raw = await whisperChunk(audio.subarray(c.start, c.end), msg.task, language, processors, prompt)
    try {
      addConfidence(raw, probabilities.chosen)
    } catch (err) {
      console.warn('Could not measure word confidence', err)
    }
    const segments = dropRepeats(groupWords(wordsFromChunks(raw, offset, end), msg.rules), last)
    if (segments.length) last = segments[segments.length - 1]
    post({ type: 'segments', jobId, segments, chunkIndex: i, audioDone: end })
  }
  // Mark trailing silence (or an all-silent file) as processed.
  post({ type: 'segments', jobId, segments: [], chunkIndex: chunks.length, audioDone: audio.length / SAMPLE_RATE })
  finish(false)
}

/** One chunk through Whisper, with word timestamps. */
async function whisperChunk(audio: Float32Array, task: 'transcribe' | 'translate', language: string, processors: LogitsProcessorList, prompt: number[] | undefined): Promise<RawChunk[]> {
  const out = await asr!(audio, {
    return_timestamps: 'word',
    task,
    language,
    logits_processor: processors,
    // The prompt replaces the usual start tokens (it already holds language and task).
    ...(prompt ? { decoder_input_ids: prompt } : {}),
  } as never)
  const result = Array.isArray(out) ? out[0] : out
  return (result.chunks ?? [{ timestamp: [0, null], text: result.text }]) as RawChunk[]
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
