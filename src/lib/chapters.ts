// Chapters: where the topic changes. Each transcript line gets a sentence
// embedding (src/workers/text.worker.ts); the text before and after every
// possible cut is compared, and cuts go where the two sides are least alike
// (TextTiling-style depth scores), nudged towards long pauses. Plain maths, so
// it's unit-tested here.

import { formatClock } from './export'
import type { Segment } from './types'

export interface Chapter {
  /** Seconds; the first chapter starts at 0. */
  start: number
  title: string
}

/** Below this, a recording is one topic: no chapters. */
export const MIN_CHAPTERS_SECONDS = 120

/** How many chapters suit a recording: about one per 4–5 minutes, between 3 and 12. */
export function chapterCount(duration: number): number {
  if (duration < MIN_CHAPTERS_SECONDS) return 0
  return Math.max(3, Math.min(12, Math.round(duration / 270)))
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
const norm = (a: ArrayLike<number>) => Math.sqrt(dot(a, a)) || 1

/** Duration-weighted mean of the vectors of lines `from`..`to` (exclusive). */
function windowVector(segments: readonly Segment[], vectors: readonly ArrayLike<number>[], from: number, to: number): Float64Array | null {
  if (to <= from) return null
  const out = new Float64Array(vectors[from].length)
  for (let i = from; i < to; i++) {
    const w = Math.max(0.5, segments[i].end - segments[i].start)
    const v = vectors[i]
    for (let k = 0; k < out.length; k++) out[k] += v[k] * w
  }
  return out
}

/**
 * Line indexes where new chapters start (never 0), best first by score, then
 * sorted by time. `vectors[i]` is the embedding of `segments[i]`.
 */
export function chapterBreaks(segments: readonly Segment[], vectors: readonly ArrayLike<number>[], duration: number): number[] {
  const want = chapterCount(duration) - 1
  if (want <= 0 || segments.length < 4 || vectors.length !== segments.length) return []
  // Compare up to this much speech on each side of a cut.
  const span = Math.max(30, Math.min(120, duration / 20))

  // Similarity across every cut between line i-1 and line i.
  const sim: number[] = new Array(segments.length).fill(1)
  let lo = 0
  let hi = 0
  for (let i = 1; i < segments.length; i++) {
    const t = segments[i].start
    while (segments[lo].start < t - span) lo++
    if (hi < i) hi = i
    while (hi < segments.length && segments[hi].start < t + span) hi++
    const a = windowVector(segments, vectors, lo, i)
    const b = windowVector(segments, vectors, i, hi)
    sim[i] = a && b ? dot(a, b) / (norm(a) * norm(b)) : 1
  }

  // Depth: how far similarity dips below the peaks on either side.
  const score: number[] = new Array(segments.length).fill(-Infinity)
  for (let i = 1; i < segments.length; i++) {
    let left = sim[i]
    for (let j = i - 1; j >= 1 && sim[j] >= left; j--) left = sim[j]
    let right = sim[i]
    for (let j = i + 1; j < segments.length && sim[j] >= right; j++) right = sim[j]
    const gap = Math.max(0, segments[i].start - segments[i - 1].end)
    score[i] = left - sim[i] + (right - sim[i]) + 0.05 * Math.min(gap, 4)
  }

  // Best cuts first, keeping chapters a reasonable length apart.
  const minLen = Math.max(30, duration / (want + 1) / 2.5)
  const order = [...score.keys()].filter((i) => i > 0).sort((x, y) => score[y] - score[x])
  const picked: number[] = []
  for (const i of order) {
    if (picked.length >= want) break
    const t = segments[i].start
    if (t < minLen || duration - t < minLen) continue
    if (picked.some((j) => Math.abs(segments[j].start - t) < minLen)) continue
    picked.push(i)
  }
  return picked.sort((a, b) => a - b)
}

/** The lines of each chapter, given the breaks. */
export function chapterLines(segments: readonly Segment[], breaks: readonly number[]): Segment[][] {
  const cuts = [0, ...breaks, segments.length]
  return cuts.slice(0, -1).map((from, k) => segments.slice(from, cuts[k + 1]))
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu
const capital = (w: string) => w.charAt(0).toLocaleUpperCase() + w.slice(1)
/** Common English words that never make a good title. Other languages lean on the IDF and length weighting. */
const STOP = new Set(
  `about above after again against all also and any are aren't because been before began being below between both but can can't cannot could did didn't does doesn't doing don't down during each even every few for from further get gets getting got had has have having her here hers herself him himself his how i'm into isn't it's its itself just know let like little lot make many may more most much must myself not now off once one only other our ours out over own really right same say said see she should since some still such than that that's the their theirs them then there these they thing things think this those through too under until upon very was wasn't way well were what when where which while who whom why will with without won't would yeah yes you your yours okay going want`.split(/\s+/),
)

/**
 * A title from the words that set a chapter apart from the others (TF-IDF), for
 * when there's no language model. Words common to every chapter score zero;
 * longer words are favoured, plurals count with their singular, and common
 * English words are skipped.
 */
export function keywordTitles(chapters: readonly string[], perTitle = 3): string[] {
  const raw = chapters.map((text) => (text.toLocaleLowerCase().match(WORD) ?? []).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)))
  const vocab = new Set(raw.flat())
  // "goals" counts as "goal" when the singular is also used.
  const base = (w: string) => (w.length > 4 && w.endsWith('s') && vocab.has(w.slice(0, -1)) ? w.slice(0, -1) : w)
  const counts = raw.map((words) => {
    const m = new Map<string, number>()
    for (const w of words) m.set(base(w), (m.get(base(w)) ?? 0) + 1)
    return m
  })
  const df = new Map<string, number>()
  for (const m of counts) for (const w of m.keys()) df.set(w, (df.get(w) ?? 0) + 1)
  return counts.map((m, k) => {
    const ranked = [...m.entries()]
      .map(([w, n]) => [w, n * Math.log(chapters.length / df.get(w)!) * Math.sqrt(Math.min(w.length, 10))] as const)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, perTitle)
      .map(([w]) => capital(w))
    return ranked.length ? ranked.join(', ') : `Part ${k + 1}`
  })
}

/** "0:00 Intro" lines, as YouTube reads them from a description. */
export function chaptersText(chapters: readonly Chapter[]): string {
  return chapters.map((c) => `${formatClock(c.start)} ${c.title}`).join('\n')
}

/** Join lines into plain text for a model, at most `max` characters, keeping lines spread across the whole span. */
export function sampleText(lines: readonly Segment[], max: number): string {
  const all = lines.map((s) => s.text.trim()).filter(Boolean)
  const full = all.join(' ')
  if (full.length <= max) return full
  // Too long: keep evenly spaced lines so the start, middle and end are all represented.
  const avg = full.length / all.length
  const keep = Math.max(1, Math.floor(max / (avg + 1)))
  const step = all.length / keep
  const out: string[] = []
  for (let k = 0; k < keep; k++) out.push(all[Math.floor(k * step)])
  return out.join(' ').slice(0, max)
}
