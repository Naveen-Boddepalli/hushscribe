import { wordOffsets } from './find'
import type { Segment, Word } from './types'
import { joinWords } from './words'

/**
 * A stretch of the recording left out of the edited version, in seconds on the
 * original timeline. The transcript keeps its words: cuts only change what
 * plays and what gets exported.
 */
export interface Cut {
  start: number
  end: number
}

/** Cuts shorter than this are dropped, and cuts closer than this are joined. */
const EPS = 0.01

/** Sorted, clamped, with overlapping or touching cuts joined. */
export function normalizeCuts(cuts: readonly Cut[], duration = Infinity): Cut[] {
  const sorted = cuts
    .map((c) => ({ start: Math.max(0, Math.min(c.start, c.end)), end: Math.min(duration, Math.max(c.start, c.end)) }))
    .filter((c) => c.end - c.start >= EPS)
    .sort((a, b) => a.start - b.start)
  const out: Cut[] = []
  for (const c of sorted) {
    const last = out[out.length - 1]
    if (last && c.start <= last.end + EPS) last.end = Math.max(last.end, c.end)
    else out.push({ ...c })
  }
  return out
}

export const addCut = (cuts: readonly Cut[], r: Cut, duration = Infinity) => normalizeCuts([...cuts, r], duration)

/** Put [start, end] back: every cut loses its overlap with it. */
export function restoreRange(cuts: readonly Cut[], r: Cut): Cut[] {
  const out: Cut[] = []
  for (const c of cuts) {
    if (c.end <= r.start || c.start >= r.end) out.push(c)
    else {
      if (c.start < r.start) out.push({ start: c.start, end: r.start })
      if (c.end > r.end) out.push({ start: r.end, end: c.end })
    }
  }
  return normalizeCuts(out)
}

export const totalCut = (cuts: readonly Cut[]) => cuts.reduce((s, c) => s + c.end - c.start, 0)

/** Seconds of [start, end] inside cuts. */
export function coverage(cuts: readonly Cut[], start: number, end: number): number {
  let s = 0
  for (const c of cuts) {
    if (c.start >= end) break
    s += Math.max(0, Math.min(end, c.end) - Math.max(start, c.start))
  }
  return s
}

/** The cut playing at time t, if any. */
export function cutAt(cuts: readonly Cut[], t: number): Cut | null {
  for (const c of cuts) {
    if (c.start > t) break
    if (t < c.end) return c
  }
  return null
}

/** True when most of [start, end] is cut (or the instant itself, for an empty span). */
export const isCut = (cuts: readonly Cut[], start: number, end: number) =>
  end > start ? coverage(cuts, start, end) >= (end - start) / 2 : cutAt(cuts, start) !== null

/** Time on the original timeline → time in the edited version. A time inside a cut maps to where the cut was. */
export function toEdited(cuts: readonly Cut[], t: number): number {
  let removed = 0
  for (const c of cuts) {
    if (c.start >= t) break
    removed += Math.min(t, c.end) - c.start
  }
  // Rounded to the microsecond so float noise doesn't reach exported times.
  return Math.round((t - removed) * 1e6) / 1e6
}

export const editedDuration = (cuts: readonly Cut[], duration: number) => toEdited(cuts, duration)

/**
 * What cutting word i removes: from its start to the next word's start, so the
 * pause after it goes too. The last word of a line ends at the word's end.
 */
export function wordSpan(words: readonly Word[], i: number): Cut {
  const w = words[i]
  const next = words[i + 1]
  return { start: w.start, end: next ? Math.max(w.end, next.start) : w.end }
}

/** What cutting words i..j (inclusive) of a line removes; the whole line when they are all its words. */
export function wordsSpan(s: Segment, i: number, j: number): Cut {
  const words = s.words ?? []
  if (i <= 0 && j >= words.length - 1) return { start: s.start, end: s.end }
  return { start: i <= 0 ? s.start : words[i].start, end: wordSpan(words, j).end }
}

/**
 * The transcript of the edited version: cut words dropped, lines that are
 * entirely cut left out, and every time moved to the edited timeline. Lines
 * without word timings are kept or dropped whole.
 */
export function cutSegments(segments: readonly Segment[], cuts: readonly Cut[]): Segment[] {
  if (!cuts.length) return segments as Segment[]
  const out: Segment[] = []
  for (const s of segments) {
    const words = s.words?.length ? s.words.filter((w) => !isCut(cuts, w.start, w.end)) : null
    if (words ? !words.length : isCut(cuts, s.start, s.end)) continue
    const start = toEdited(cuts, s.start)
    // When the last word is cut, the line ends with the last word left.
    const lastKept = words?.[words.length - 1]
    const end = lastKept && lastKept !== s.words![s.words!.length - 1] ? toEdited(cuts, lastKept.end) : toEdited(cuts, s.end)
    if (end - start < EPS) continue
    const moved = words?.map((w) => ({ ...w, start: toEdited(cuts, w.start), end: toEdited(cuts, w.end) }))
    out.push({ ...s, start, end, ...(moved ? { words: moved, text: moved.length === s.words!.length ? s.text : joinWords(moved) } : null) })
  }
  return out
}

/**
 * Cuts that shorten every pause longer than `longer` seconds down to `keep`
 * (half of it on each side), including silence before the first word and after
 * the last. Uses word timings where there are any, otherwise line times.
 */
export function pauseCuts(segments: readonly Segment[], duration: number, longer = 1, keep = 0.4): Cut[] {
  const spans: Cut[] = []
  for (const s of segments) {
    if (s.words?.length) for (const w of s.words) spans.push({ start: w.start, end: w.end })
    else spans.push({ start: s.start, end: s.end })
  }
  spans.sort((a, b) => a.start - b.start)
  const out: Cut[] = []
  let prevEnd = 0
  let first = true
  for (const sp of spans) {
    const gap = sp.start - prevEnd
    // Before the first word there's nothing to keep a pause for: keep only half.
    const pad = first ? keep / 2 : keep
    if (gap > Math.max(longer, pad)) out.push({ start: first ? 0 : prevEnd + keep / 2, end: sp.start - keep / 2 })
    prevEnd = Math.max(prevEnd, sp.end)
    first = false
  }
  if (spans.length && duration - prevEnd > Math.max(longer, keep / 2)) out.push({ start: prevEnd + keep / 2, end: duration })
  return normalizeCuts(out, duration)
}

/**
 * The parts of [start, end) that stay, each with its time in the edited
 * version, and whether it starts right after a cut or ends right before one
 * (where the audio needs a short fade so the join doesn't click).
 */
export function keptSlices(cuts: readonly Cut[], start: number, end: number): { start: number; end: number; to: number; afterCut: boolean; beforeCut: boolean }[] {
  const out: { start: number; end: number; to: number; afterCut: boolean; beforeCut: boolean }[] = []
  let t = start
  let afterCut = false
  for (const c of cuts) {
    if (c.end <= t) continue
    if (c.start >= end) break
    if (c.start > t) out.push({ start: t, end: c.start, to: toEdited(cuts, t), afterCut, beforeCut: true })
    t = Math.max(t, c.end)
    afterCut = true
    if (t >= end) break
  }
  if (t < end) out.push({ start: t, end, to: toEdited(cuts, t), afterCut, beforeCut: false })
  return out
}

/**
 * Cut the words of line `i` that overlap characters [from, to) of its text, or
 * the whole line without a range. When they are all cut already, put them back.
 * Cutting to the end of a line takes the pause after it too, up to the next
 * line (or the end of the recording), as cutting a word does.
 */
export function toggleCut(cuts: readonly Cut[], segments: readonly Segment[], i: number, from?: number, to?: number, duration = Infinity): Cut[] {
  const s = segments[i]
  if (!s) return cuts as Cut[]
  let span: Cut
  let allCut: boolean
  const offsets = s.words?.length ? wordOffsets(s.text, s.words) : []
  if (offsets.length) {
    const picked = from === undefined || to === undefined || to <= from ? offsets : offsets.filter((o) => o.to > from && o.from < to)
    const chosen = picked.length ? picked : offsets
    const index = chosen.map((o) => s.words!.indexOf(o.word))
    span = wordsSpan(s, Math.min(...index), Math.max(...index))
    allCut = chosen.every((o) => isCut(cuts, o.word.start, o.word.end))
  } else {
    span = { start: s.start, end: s.end }
    allCut = isCut(cuts, s.start, s.end)
  }
  if (span.end >= s.end - EPS) {
    const next = segments[i + 1]?.start ?? duration
    if (Number.isFinite(next) && next > span.end) span = { ...span, end: next }
  }
  return allCut ? restoreRange(cuts, span) : addCut(cuts, span, duration)
}

/** How much of a line is cut: none, some words, or all of it. */
export function lineCut(cuts: readonly Cut[], s: Segment): 'none' | 'some' | 'all' {
  if (!cuts.length || coverage(cuts, s.start, s.end) === 0) return 'none'
  if (!s.words?.length) return isCut(cuts, s.start, s.end) ? 'all' : 'none'
  const n = s.words.filter((w) => isCut(cuts, w.start, w.end)).length
  return n === 0 ? 'none' : n === s.words.length ? 'all' : 'some'
}

/** Only unambiguous, timed English hesitations. Leave "like", "well" and "you know" alone. */
export function fillerCuts(segments: readonly Segment[], cuts: readonly Cut[]): Cut[] {
  const found: Cut[] = []
  for (const { words } of segments) {
    if (!words) continue
    words.forEach((word, i) => {
      if (!/^[\s\p{P}]*u+(?:m+|h+)[\s\p{P}]*$/iu.test(word.text)) return
      if (word.end - word.start < EPS || isCut(cuts, word.start, word.end)) return
      found.push(wordSpan(words, i))
    })
  }
  return found
}
