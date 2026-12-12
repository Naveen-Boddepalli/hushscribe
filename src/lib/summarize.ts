// Summary, key points and chapters for a finished transcript, made on this device.
//
// 1. Chapters: sentence embeddings (MiniLM) find where the topic changes
//    (src/lib/chapters.ts). Recordings under 2 minutes are one section.
// 2. Writing: each section is summarized, then the section summaries are
//    summarized again (map-reduce), so long recordings fit small models. The
//    writer is the browser's own Summarizer API (Chrome on a computer) or a
//    small local model (Qwen2.5 0.5B on WebGPU). Without either, chapters still
//    get keyword titles.

import { chapterBreaks, chapterCount, chapterLines, keywordTitles, sampleText, type Chapter } from './chapters'
import { languageLabel } from './translate'
import type { Segment } from './types'

export interface Summary {
  tldr: string
  points: string[]
  chapters: Chapter[]
  engine: 'browser' | 'local' | 'keywords'
  createdAt: number
}

export const EMBED_EN = { repo: 'Xenova/all-MiniLM-L6-v2', mb: 23 }
export const EMBED_MULTI = { repo: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', mb: 118 }
// 4-bit weights with 32-bit activations: Qwen2.5 overflows in fp16 (q4f16 writes gibberish on WebGPU).
export const LOCAL_LLM = { repo: 'onnx-community/Qwen2.5-0.5B-Instruct', dtype: 'q4', mb: 786 }
export const embedModel = (language: string) => (language === 'en' ? EMBED_EN : EMBED_MULTI)

export type SummaryPlan = { engine: 'browser'; ready: boolean } | { engine: 'local' } | { engine: 'keywords' }

// ── Browser Summarizer API (typed loosely: it's new and Chromium-only) ──────
type SumType = 'tldr' | 'key-points' | 'headline'
interface SummarizerOptions {
  type: SumType
  format: 'plain-text'
  length: 'short' | 'medium' | 'long'
  expectedInputLanguages?: string[]
  outputLanguage?: string
  sharedContext?: string
  signal?: AbortSignal
  monitor?: (m: EventTarget) => void
}
interface BrowserSummarizer {
  inputQuota?: number
  measureInputUsage?(text: string): Promise<number>
  summarize(text: string, o?: { signal?: AbortSignal }): Promise<string>
  destroy(): void
}
interface SummarizerStatic {
  availability(o: Omit<SummarizerOptions, 'signal' | 'monitor'>): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create(o: SummarizerOptions): Promise<BrowserSummarizer>
}
const browserApi = () => (globalThis as typeof globalThis & { Summarizer?: SummarizerStatic }).Summarizer
const hasWebGpu = () => typeof navigator !== 'undefined' && 'gpu' in navigator && !!(navigator as Navigator & { gpu?: unknown }).gpu

const options = (type: SumType, length: SummarizerOptions['length'], language: string): SummarizerOptions => ({
  type,
  format: 'plain-text',
  length,
  expectedInputLanguages: [language],
  outputLanguage: language,
  sharedContext: 'A transcript of a spoken recording.',
})

/** Who writes the summary here: the browser, the local model, or nobody (keyword chapter titles only). */
export async function planSummary(language: string): Promise<SummaryPlan> {
  const api = browserApi()
  if (api) {
    try {
      const a = await api.availability(options('tldr', 'short', language))
      if (a !== 'unavailable') return { engine: 'browser', ready: a === 'available' }
    } catch {
      // Language not supported by the browser's model: try the local one.
    }
  }
  return hasWebGpu() ? { engine: 'local' } : { engine: 'keywords' }
}

export interface SummaryProgress {
  label: string
  /** 0 to 1, or null when unknown. */
  fraction: number | null
}

/** Pull bullet points out of model output: "- x", "* x", "1. x", or one per line. */
export function parsePoints(text: string): string[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•‣–]|\d+[.)])\s*/, '').trim())
    .filter((l) => l && !/^(here are|key points|main points)\b.*:$/i.test(l))
  // One paragraph: split it into sentences instead.
  const items = lines.length === 1 ? lines[0].split(/(?<=[.!?。！？])\s+/).filter(Boolean) : lines
  return items.slice(0, 8)
}

/** Most words a chapter title keeps. */
const TITLE_WORDS = 8

/** Tidy a model's title: no quotes, label or full stop, the main part of a "Title: subtitle", at most 8 words. */
export function cleanTitle(text: string): string {
  let t = text
    .split('\n')[0]
    .replace(/^\s*(?:title|headline)\s*:\s*/i, '')
    .replace(/^["'“”‘’*#\s]+|["'“”‘’*\s]+$/g, '')
    .trim()
  // "Main title: a long subtitle" keeps the main title.
  const head = t.split(/\s*[:–—]\s+/)[0]
  if (head !== t && head.split(/\s+/).length >= 2) t = head
  const words = t.split(/\s+/)
  if (words.length > TITLE_WORDS) t = `${words.slice(0, TITLE_WORDS).join(' ')}…`
  return t.replace(/[.。]$/, '').trim()
}

/** The three things the writer is asked for. */
type Ask = (kind: 'section' | 'title' | 'overall' | 'points', text: string) => Promise<string>

interface Writer {
  ask: Ask
  /** Characters of transcript one request can take. */
  budget: number
  close(): void
}

async function browserWriter(language: string, onProgress: (p: SummaryProgress) => void, signal: AbortSignal): Promise<Writer> {
  const api = browserApi()!
  const monitor = (m: EventTarget) =>
    m.addEventListener('downloadprogress', (e) => onProgress({ label: 'Downloading the browser’s summary model', fraction: (e as ProgressEvent).loaded }))
  // Started together, inside the click, in case the model needs a gesture to download.
  const [tldr, longTldr, headline, points] = await Promise.all([
    api.create({ ...options('tldr', 'short', language), signal, monitor }),
    api.create({ ...options('tldr', 'medium', language), signal }),
    api.create({ ...options('headline', 'short', language), signal }),
    api.create({ ...options('key-points', 'medium', language), signal }),
  ])
  const quota = tldr.inputQuota ?? 4000
  // About 3 characters per token, leaving room for the instructions.
  let budget = Math.max(1000, Math.min(12_000, Math.floor(quota * 3 * 0.8)))
  if (tldr.measureInputUsage) {
    const probe = 'word '.repeat(Math.floor(budget / 5))
    const used = await tldr.measureInputUsage(probe).catch(() => 0)
    if (used > quota * 0.9) budget = Math.floor(budget * ((quota * 0.8) / used))
  }
  const by = { section: tldr, title: headline, overall: longTldr, points }
  return {
    budget,
    ask: (kind, text) => by[kind].summarize(text, { signal }),
    close: () => [tldr, longTldr, headline, points].forEach((s) => s.destroy()),
  }
}

function localWriter(language: string, onProgress: (p: SummaryProgress) => void, signal: AbortSignal): Writer {
  const lang = languageLabel(language)
  const system = `You summarize transcripts of spoken recordings. Write in ${lang}. Reply with the answer only, no introduction.`
  const prompts = {
    section: (t: string) => `Summarize this part of a transcript in 2 sentences.\n\nTranscript:\n${t}`,
    title: (t: string) => `Write a short title (2 to 6 words) for this summary. Reply with the title only.\n\nSummary:\n${t}`,
    overall: (t: string) => `These are summaries of the parts of one recording, in order. Summarize the whole recording in 3 sentences.\n\n${t}`,
    points: (t: string) => `List the 3 to 6 main points of this recording as short bullet points, each starting with "- ".\n\n${t}`,
  }
  const tokens = { section: 120, title: 20, overall: 180, points: 200 }
  return {
    budget: 4000,
    ask: async (kind, text) => (await generate([{ system, user: prompts[kind](text), maxTokens: tokens[kind] }], onProgress, signal))[0],
    close: () => {},
  }
}

/**
 * Chapters, summary and key points for `segments`. Call it straight from a
 * click: the browser's model may need a user gesture to download.
 */
export async function summarize(
  segments: readonly Segment[],
  duration: number,
  language: string,
  plan: SummaryPlan,
  onProgress: (p: SummaryProgress) => void,
  signal: AbortSignal,
): Promise<Summary> {
  const lines = segments.filter((s) => s.text.trim())
  // Start the browser's model first, while the click still counts as a gesture.
  const writerReady = plan.engine === 'browser' ? browserWriter(language, onProgress, signal) : null
  writerReady?.catch(() => {})

  // 1. Sections.
  let groups: Segment[][] = [lines]
  if (chapterCount(duration) > 0 && lines.length >= 4) {
    onProgress({ label: 'Finding where the topic changes', fraction: null })
    const vectors = await embed(lines.map((s) => s.text), embedModel(language).repo, onProgress, signal)
    groups = chapterLines(lines, chapterBreaks(lines, vectors, duration))
  }
  const hasChapters = groups.length > 1
  const keywordNames = hasChapters ? keywordTitles(groups.map((g) => g.map((s) => s.text).join(' '))) : []
  const chaptersFrom = (titles: string[]): Chapter[] => (hasChapters ? groups.map((g, k) => ({ start: k === 0 ? 0 : g[0].start, title: titles[k] || keywordNames[k] })) : [])

  if (plan.engine === 'keywords') return { tldr: '', points: [], chapters: chaptersFrom(keywordNames), engine: 'keywords', createdAt: Date.now() }

  // 2. Writing.
  const writer = writerReady ? await writerReady : localWriter(language, onProgress, signal)
  try {
    const steps = groups.length * (hasChapters ? 2 : 1) + 2
    let done = 0
    const step = async (label: string, run: () => Promise<string>) => {
      onProgress({ label, fraction: done / steps })
      const out = (await run()).trim()
      done++
      return out
    }
    const sections: string[] = []
    const titles: string[] = []
    for (let k = 0; k < groups.length; k++) {
      signal.throwIfAborted()
      const what = hasChapters ? `Summarizing chapter ${k + 1} of ${groups.length}` : 'Summarizing'
      const section = await step(what, () => writer.ask('section', sampleText(groups[k], writer.budget)))
      sections.push(section)
      if (hasChapters) titles.push(cleanTitle(await step(`Naming chapter ${k + 1}`, () => writer.ask('title', section))))
    }
    const joined = sections.join('\n\n').slice(0, writer.budget)
    const tldr = hasChapters ? await step('Writing the summary', () => writer.ask('overall', joined)) : (done++, sections[0])
    const points = parsePoints(await step('Picking the key points', () => writer.ask('points', hasChapters ? joined : sampleText(lines, writer.budget))))
    onProgress({ label: 'Done', fraction: 1 })
    return { tldr, points, chapters: chaptersFrom(titles), engine: plan.engine, createdAt: Date.now() }
  } finally {
    writer.close()
  }
}

export type ActionItem = Pick<Segment, 'start' | 'text'>

/** Quote explicit commitments and requests so the user can check them against the recording. */
export function actionItems(segments: readonly Segment[], language: string): ActionItem[] {
  if (language !== 'en') return []
  const out: ActionItem[] = []
  const commitment = /^(?:(?:i|we)(?:['’]ll| will| need to)|(?:can|could|would) you(?: please)?|please|action item[,:]?|remind me to)\s+(?!(?:not|never|be|have to|don['’]t)\b)\p{L}/iu
  let text = ''
  let start = 0
  const flush = () => {
    if (commitment.test(text)) out.push({ start, text })
    text = ''
  }
  for (const [i, s] of segments.entries()) {
    const prev = segments[i - 1]
    if (prev && (prev.speaker !== s.speaker || s.start - prev.end > 1.5 || text.length > 300)) flush()
    for (const part of s.text.trim().split(/(?<=[.!?])\s+/)) {
      if (!part) continue
      if (!text) start = s.start
      text = text ? text + ' ' + part : part
      if (/[.!?]$/.test(part)) flush()
    }
  }
  flush()
  return out
}

/** The summary as a Markdown document. */
export function summaryMarkdown(title: string, s: Summary, clock: (t: number) => string, actions: ActionItem[] = []): string {
  const out = [`# ${title}`, '']
  if (s.tldr) out.push('## Summary', '', s.tldr, '')
  if (s.points.length) out.push('## Key points', '', ...s.points.map((p) => `- ${p}`), '')
  if (actions.length) out.push('## Possible action items', '', ...actions.map(a => `- [ ] ${clock(a.start)} ${a.text}`), '')
  if (s.chapters.length) out.push('## Chapters', '', ...s.chapters.map((c) => `- ${clock(c.start)} ${c.title}`), '')
  return out.join('\n')
}

// ── Text worker (embeddings and the local model) ──────────────────────────

export type TextToWorker =
  | { type: 'embed'; jobId: number; repo: string; texts: string[] }
  | { type: 'generate'; jobId: number; repo: string; dtype: string; prompts: { system: string; user: string; maxTokens: number }[] }
  | { type: 'cancel'; jobId: number }
export type TextFromWorker =
  | { type: 'download'; jobId: number; loaded: number; total: number; repo: string }
  | { type: 'embedded'; jobId: number; dims: number; data: Float32Array }
  | { type: 'generated'; jobId: number; texts: string[] }
  | { type: 'error'; jobId: number; message: string }

let worker: Worker | null = null
let nextJob = 0
/** A job message before it gets its id (Omit, applied to each member of the union). */
type JobRequest = Exclude<TextToWorker, { type: 'cancel' }> extends infer M ? (M extends unknown ? Omit<M, 'jobId'> : never) : never

function call<T>(msg: JobRequest, onProgress: (p: SummaryProgress) => void, signal: AbortSignal, pick: (m: TextFromWorker) => T | undefined): Promise<T> {
  worker ??= new Worker(new URL('../workers/text.worker.ts', import.meta.url), { type: 'module' })
  const w = worker
  const jobId = ++nextJob
  return new Promise<T>((resolve, reject) => {
    const finish = () => {
      w.removeEventListener('message', onMessage)
      signal.removeEventListener('abort', stop)
    }
    const stop = () => {
      w.postMessage({ type: 'cancel', jobId } satisfies TextToWorker)
      finish()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    const onMessage = (e: MessageEvent<TextFromWorker>) => {
      const m = e.data
      if (m.jobId !== jobId) return
      if (m.type === 'download') {
        const name = m.repo === LOCAL_LLM.repo ? 'the summary model' : 'the topic model'
        onProgress({ label: `Downloading ${name}`, fraction: m.total ? m.loaded / m.total : null })
        return
      }
      if (m.type === 'error') {
        finish()
        reject(new Error(m.message))
        return
      }
      const out = pick(m)
      if (out !== undefined) {
        finish()
        resolve(out)
      }
    }
    w.addEventListener('message', onMessage)
    signal.addEventListener('abort', stop)
    w.postMessage({ ...msg, jobId } as TextToWorker)
  })
}

function embed(texts: string[], repo: string, onProgress: (p: SummaryProgress) => void, signal: AbortSignal): Promise<Float32Array[]> {
  return call({ type: 'embed', repo, texts }, onProgress, signal, (m) => {
    if (m.type !== 'embedded') return undefined
    return Array.from({ length: m.data.length / m.dims }, (_, i) => m.data.subarray(i * m.dims, (i + 1) * m.dims))
  })
}

function generate(prompts: { system: string; user: string; maxTokens: number }[], onProgress: (p: SummaryProgress) => void, signal: AbortSignal): Promise<string[]> {
  return call({ type: 'generate', repo: LOCAL_LLM.repo, dtype: LOCAL_LLM.dtype, prompts }, onProgress, signal, (m) => (m.type === 'generated' ? m.texts : undefined))
}
