import type { Segment, Word } from './types'
import { retextWords } from './words'

/** One caption on screen: a run of words with their times. */
export interface Cue {
  start: number
  end: number
  words: Word[]
}

const SENTENCE_END = /[.!?…。！？,;:，、]$/

/**
 * Words for a line; lines without word timings get them spread by length.
 * Text keeps its leading space (none between CJK characters).
 */
function lineWords(s: Segment): Word[] {
  const words = s.words?.length ? s.words : retextWords([], s.text, s.start, s.end)
  return words.filter((w) => w.text.trim())
}

/**
 * Captions to show. With wordsPerCaption 0 each transcript line is one
 * caption; otherwise lines are cut into groups of up to that many words,
 * ending a group early at punctuation so phrases stay together.
 */
export function buildCues(segments: Segment[], wordsPerCaption: number): Cue[] {
  const cues: Cue[] = []
  for (const s of segments) {
    const words = lineWords(s)
    if (!words.length) continue
    if (wordsPerCaption <= 0) {
      cues.push({ start: s.start, end: s.end, words })
      continue
    }
    const groups: Word[][] = []
    let cur: Word[] = []
    for (const w of words) {
      cur.push(w)
      if (cur.length >= wordsPerCaption || SENTENCE_END.test(w.text.trim())) {
        groups.push(cur)
        cur = []
      }
    }
    if (cur.length) groups.push(cur)
    // Each group stays up until the next one starts, so captions don't flicker.
    groups.forEach((g, i) => {
      const start = i === 0 ? Math.min(s.start, g[0].start) : g[0].start
      const end = i === groups.length - 1 ? s.end : groups[i + 1][0].start
      cues.push({ start, end: Math.max(end, start), words: g })
    })
  }
  return cues
}

/** The cue on screen at time t, or null (cues sorted by start). */
export function cueAt(cues: Cue[], t: number): Cue | null {
  let lo = 0
  let hi = cues.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const c = cues[mid]
    if (t < c.start) hi = mid - 1
    else if (t >= c.end) lo = mid + 1
    else return c
  }
  return null
}

/** Index of the word being spoken in a cue at time t (-1 before the first). */
export function activeWord(cue: Cue, t: number): number {
  for (let i = cue.words.length - 1; i >= 0; i--) if (cue.words[i].start <= t) return i
  return -1
}
