import { setText } from './edit'
import type { Segment, Word } from './types'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Case-insensitive unless asked; the query is literal text, not a pattern. */
export function findRegex(query: string, matchCase: boolean): RegExp | null {
  return query ? new RegExp(escape(query), matchCase ? 'g' : 'gi') : null
}

/** Start offsets of every match of `query` in `text`. */
export function findMatches(text: string, query: string, matchCase: boolean): number[] {
  const re = findRegex(query, matchCase)
  if (!re) return []
  return [...text.matchAll(re)].map((m) => m.index)
}

/** Replace every match across the transcript, as one undoable change. */
export function replaceAll(segs: Segment[], query: string, replacement: string, matchCase: boolean): { segments: Segment[]; count: number } {
  const re = findRegex(query, matchCase)
  if (!re) return { segments: segs, count: 0 }
  let count = 0
  let out = segs
  for (const s of segs) {
    const n = s.text.match(re)?.length ?? 0
    if (!n) continue
    count += n
    out = setText(out, s.id, s.text.replace(re, () => replacement))
  }
  return { segments: out, count }
}

/** Replace one match at a known offset in one line. */
export function replaceAt(segs: Segment[], id: string, offset: number, length: number, replacement: string): Segment[] {
  const s = segs.find((x) => x.id === id)
  if (!s) return segs
  return setText(segs, id, s.text.slice(0, offset) + replacement + s.text.slice(offset + length))
}

/**
 * Character range of each word inside its line's text, found in order. Words
 * whose text can't be located (rare, after unusual edits) are skipped.
 */
export function wordOffsets(text: string, words: Word[]): Array<{ word: Word; from: number; to: number }> {
  const out: Array<{ word: Word; from: number; to: number }> = []
  let pos = 0
  for (const w of words) {
    const t = w.text.trim()
    if (!t) continue
    const i = text.indexOf(t, pos)
    if (i < 0) continue
    out.push({ word: w, from: i, to: i + t.length })
    pos = i + t.length
  }
  return out
}

/** Index of the word being spoken at time t, or -1. */
export function wordAt(words: Word[], t: number): number {
  for (let i = words.length - 1; i >= 0; i--) {
    if (words[i].start <= t) return t < Math.max(words[i].end, words[i + 1]?.start ?? words[i].end) + 0.05 ? i : -1
  }
  return -1
}
