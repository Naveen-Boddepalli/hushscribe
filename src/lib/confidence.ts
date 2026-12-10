import type { Segment } from './types'

/**
 * How sure Whisper was of each word: the mean probability it gave the tokens
 * that spell the word, counting text tokens only (as openai-whisper's word
 * probabilities do). Words below UNSURE are worth checking.
 */
export const UNSURE = 0.6

/**
 * Give each word the mean probability of the tokens that spell it.
 * `tokens` are the text tokens Whisper chose, in order, each with the
 * character offset where its text ends in `text` (the decoded run of all of
 * them) and its probability. Words are found in `text` in order; a word that
 * can't be found gets undefined.
 */
export function wordConfidence(words: readonly { text: string }[], text: string, tokens: readonly { end: number; p: number }[]): (number | undefined)[] {
  const out: (number | undefined)[] = []
  let pos = 0
  let t = 0
  for (const w of words) {
    const needle = w.text.trim()
    const from = needle ? text.indexOf(needle, pos) : -1
    if (from < 0) {
      out.push(undefined)
      continue
    }
    const to = from + needle.length
    pos = to
    // Skip tokens that end before the word starts, then take every token that overlaps it.
    while (t < tokens.length && tokens[t].end <= from) t++
    let sum = 0
    let n = 0
    for (let k = t; k < tokens.length; k++) {
      const start = k > 0 ? tokens[k - 1].end : 0
      if (start >= to) break
      sum += tokens[k].p
      n++
    }
    out.push(n ? Math.round((sum / n) * 1000) / 1000 : undefined)
  }
  return out
}

/** The part of text[from, to) without punctuation or spaces at either end, so a word can be replaced without its comma. */
export function wordCore(text: string, from: number, to: number): { from: number; to: number } {
  const edge = /[\p{L}\p{N}]/u
  let a = from
  let b = to
  while (a < b && !edge.test(text[a])) a++
  while (b > a && !edge.test(text[b - 1])) b--
  return a < b ? { from: a, to: b } : { from, to }
}

/** Where an unsure word is: its line, its index among the line's words, and when it's spoken. */
export interface UnsureWord {
  id: string
  index: number
  start: number
  end: number
  confidence: number
}

/** Every word below `threshold`, in transcript order. */
export function unsureWords(segments: readonly Segment[], threshold = UNSURE): UnsureWord[] {
  const out: UnsureWord[] = []
  for (const s of segments)
    s.words?.forEach((w, index) => {
      if (w.confidence !== undefined && w.confidence < threshold && w.text.trim()) out.push({ id: s.id, index, start: w.start, end: w.end, confidence: w.confidence })
    })
  return out
}

/** The unsure word after (or before) time t, wrapping around. */
export function nextUnsure(list: readonly UnsureWord[], t: number, dir: 1 | -1): UnsureWord | null {
  if (!list.length) return null
  if (dir === 1) return list.find((u) => u.start > t + 0.01) ?? list[0]
  for (let i = list.length - 1; i >= 0; i--) if (list[i].start < t - 0.01) return list[i]
  return list[list.length - 1]
}

/** Mark a word as checked: it's right as it is. */
export function markChecked(segments: Segment[], id: string, index: number): Segment[] {
  const i = segments.findIndex((s) => s.id === id)
  const w = segments[i]?.words?.[index]
  if (!w || w.confidence === undefined) return segments
  const words = segments[i].words!.slice()
  words[index] = { ...w, confidence: 1 }
  const next = segments.slice()
  next[i] = { ...segments[i], words }
  return next
}
