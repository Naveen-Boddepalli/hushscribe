// Translating a finished transcript into another language, on this device.
// Each line is translated on its own, so the new transcript keeps every line's
// timing and speaker and works with the subtitle, caption and video exports.
//
// Two engines:
// - the browser's own Translator API (Chrome and Edge on a computer): small
//   language packs that the browser downloads and runs itself;
// - Opus-MT models (Helsinki-NLP, via Transformers.js in a worker) everywhere
//   else: one model per language pair, or two chained through English.

import { LANGUAGES } from './models'
import type { Segment } from './types'
import { retextWords } from './words'

/** Languages offered as translation targets (the transcription list plus a few Opus-MT covers well). */
export const TRANSLATION_LANGUAGES: [code: string, name: string][] = [
  ...LANGUAGES.filter(([c]) => c !== 'auto'),
  ['sv', 'Swedish'],
  ['da', 'Danish'],
  ['fi', 'Finnish'],
  ['cs', 'Czech'],
  ['ro', 'Romanian'],
  ['hu', 'Hungarian'],
  ['th', 'Thai'],
].sort((a, b) => (a[0] === 'en' ? -1 : b[0] === 'en' ? 1 : a[1].localeCompare(b[1]))) as [string, string][]

export const languageLabel = (code: string) =>
  TRANSLATION_LANGUAGES.find(([c]) => c === code)?.[1] ?? new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code

/** One Opus-MT model: the Hub repo, and the target token some multi-target models need. */
export interface OpusModel {
  repo: string
  prefix?: string
}

// Opus-MT models converted for Transformers.js (Xenova/opus-mt-*). Only models
// trained on general text are listed (the "jap" ones are Bible-only).
const TO_EN = ['af', 'ar', 'cs', 'da', 'de', 'es', 'et', 'fi', 'fr', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'xh', 'zh']
const FROM_EN = ['af', 'ar', 'cs', 'da', 'de', 'es', 'fi', 'fr', 'hi', 'hu', 'id', 'it', 'nl', 'ro', 'ru', 'sv', 'uk', 'vi', 'xh', 'zh']
const DIRECT = ['da-de', 'de-es', 'de-fr', 'es-de', 'es-fr', 'es-it', 'es-ru', 'fi-de', 'fr-de', 'fr-es', 'fr-ro', 'fr-ru', 'it-es', 'it-fr', 'nl-fr', 'ro-fr', 'ru-es', 'ru-fr', 'ru-uk', 'uk-ru']
/** Multi-target models want the target named in a sentence-initial token. */
const PREFIX: Record<string, string> = { 'en-zh': '>>cmn_Hans<< ', 'en-ar': '>>ara<< ', 'en-pt': '>>pt<< ' }
/** Portuguese is covered by the Romance group models. */
const GROUP: Record<string, string> = { 'pt-en': 'ROMANCE-en', 'en-pt': 'en-ROMANCE' }

function model(from: string, to: string): OpusModel | null {
  const pair = `${from}-${to}`
  const known = GROUP[pair] ?? ((to === 'en' && TO_EN.includes(from)) || (from === 'en' && FROM_EN.includes(to)) || DIRECT.includes(pair) ? pair : null)
  return known ? { repo: `Xenova/opus-mt-${known}`, prefix: PREFIX[pair] } : null
}

/** The Opus-MT models that translate `from` into `to`: one direct model, two through English, or null. */
export function opusRoute(from: string, to: string): OpusModel[] | null {
  if (from === to) return null
  const direct = model(from, to)
  if (direct) return [direct]
  if (from === 'en' || to === 'en') return null
  const a = model(from, 'en')
  const b = model('en', to)
  return a && b ? [a, b] : null
}

/** Rough download for an Opus-MT model (8-bit encoder and decoder), for the label before it starts. */
export const OPUS_MODEL_MB = 115

export type Plan =
  | { engine: 'browser'; ready: boolean }
  | { engine: 'opus'; models: OpusModel[] }
  | { engine: 'none' }

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available'
interface BrowserTranslator {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>
  destroy(): void
}
interface TranslatorStatic {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>
  create(o: { sourceLanguage: string; targetLanguage: string; signal?: AbortSignal; monitor?: (m: EventTarget) => void }): Promise<BrowserTranslator>
}
const browserApi = () => (globalThis as typeof globalThis & { Translator?: TranslatorStatic }).Translator

/** How `from` → `to` would be translated here: the browser's translator if it has the pair, else Opus-MT. */
export async function planTranslation(from: string, to: string): Promise<Plan> {
  if (from === to) return { engine: 'none' }
  const api = browserApi()
  if (api) {
    try {
      const a = await api.availability({ sourceLanguage: from, targetLanguage: to })
      if (a !== 'unavailable') return { engine: 'browser', ready: a === 'available' }
    } catch {
      // Unknown language code: try Opus-MT.
    }
  }
  const models = opusRoute(from, to)
  return models ? { engine: 'opus', models } : { engine: 'none' }
}

export interface Progress {
  phase: 'download' | 'translate'
  /** 0 to 1, or null when unknown. */
  fraction: number | null
}

/**
 * Translate `texts` from `from` to `to` with the engine in `plan`. Call it
 * straight from a click: the browser's translator may need a user gesture to
 * download its language pack. Empty lines stay empty.
 */
export async function translateTexts(texts: string[], from: string, to: string, plan: Plan, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<string[]> {
  if (plan.engine === 'none') throw new Error(`Translating ${languageLabel(from)} into ${languageLabel(to)} isn't available here`)
  if (plan.engine === 'opus') return opusTranslate(texts, plan.models, onProgress, signal)

  const api = browserApi()!
  const translator = await api.create({
    sourceLanguage: from,
    targetLanguage: to,
    signal,
    monitor: (m) =>
      m.addEventListener('downloadprogress', (e) => onProgress({ phase: 'download', fraction: (e as ProgressEvent).loaded })),
  })
  try {
    const out: string[] = []
    for (let i = 0; i < texts.length; i++) {
      signal.throwIfAborted()
      const t = texts[i].trim()
      out.push(t ? await translator.translate(t, { signal }) : '')
      onProgress({ phase: 'translate', fraction: (i + 1) / texts.length })
    }
    return out
  } finally {
    translator.destroy()
  }
}

/** The transcript's lines with their text replaced, keeping times and speakers. */
export function translatedSegments(segments: readonly Segment[], texts: readonly string[]): Segment[] {
  if (texts.length !== segments.length) throw new Error(`Expected ${segments.length} translated lines, got ${texts.length}`)
  return segments.map((s, i) => {
    const text = texts[i].replace(/\s+/g, ' ').trim()
    // Word times are spread over the line; the caption highlight follows them.
    const words = retextWords([], text, s.start, s.end)
    return { id: s.id, start: s.start, end: s.end, text, ...(words.length ? { words } : {}), ...(s.speaker ? { speaker: s.speaker } : {}) }
  })
}

// ── Opus-MT worker ─────────────────────────────────────────────────────────

let worker: Worker | null = null
let nextJob = 0

function opusTranslate(texts: string[], models: OpusModel[], onProgress: (p: Progress) => void, signal: AbortSignal): Promise<string[]> {
  worker ??= new Worker(new URL('../workers/translate.worker.ts', import.meta.url), { type: 'module' })
  const w = worker
  const jobId = ++nextJob
  return new Promise((resolve, reject) => {
    const stop = () => {
      w.postMessage({ type: 'cancel', jobId } satisfies TranslateToWorker)
      done()
      reject(new DOMException('Translation cancelled', 'AbortError'))
    }
    const done = () => {
      w.removeEventListener('message', onMessage)
      signal.removeEventListener('abort', stop)
    }
    const onMessage = (e: MessageEvent<TranslateFromWorker>) => {
      const m = e.data
      if (m.jobId !== jobId) return
      if (m.type === 'download') onProgress({ phase: 'download', fraction: m.total ? m.loaded / m.total : null })
      else if (m.type === 'progress') onProgress({ phase: 'translate', fraction: m.fraction })
      else if (m.type === 'done') {
        done()
        resolve(m.texts)
      } else if (m.type === 'error') {
        done()
        reject(new Error(m.message))
      }
    }
    w.addEventListener('message', onMessage)
    signal.addEventListener('abort', stop)
    w.postMessage({ type: 'translate', jobId, models, texts } satisfies TranslateToWorker)
  })
}

export type TranslateToWorker = { type: 'translate'; jobId: number; models: OpusModel[]; texts: string[] } | { type: 'cancel'; jobId: number }
export type TranslateFromWorker =
  | { type: 'download'; jobId: number; loaded: number; total: number }
  | { type: 'progress'; jobId: number; fraction: number }
  | { type: 'done'; jobId: number; texts: string[] }
  | { type: 'error'; jobId: number; message: string }
