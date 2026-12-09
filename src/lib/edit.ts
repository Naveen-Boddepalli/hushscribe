import { newId } from './segments'
import type { Segment, Word } from './types'
import { joinWords, retextWords } from './words'

/** Shortest line the editor will create, in seconds. */
export const MIN_SEGMENT = 0.1

const indexOf = (segs: Segment[], id: string) => segs.findIndex((s) => s.id === id)

function replaceAt(segs: Segment[], i: number, count: number, ...items: Segment[]) {
  const out = segs.slice()
  out.splice(i, count, ...items)
  return out
}

/** Replace a line's text, keeping word timings in step. Empty text deletes the line. */
export function setText(segs: Segment[], id: string, text: string): Segment[] {
  const i = indexOf(segs, id)
  if (i < 0) return segs
  const s = segs[i]
  const t = text.replace(/\s+/g, ' ').trim()
  if (t === s.text) return segs
  if (!t) return replaceAt(segs, i, 1)
  const words = s.words?.length ? retextWords(s.words, t, s.start, s.end) : undefined
  return replaceAt(segs, i, 1, { ...s, text: t, words })
}

export interface SplitResult {
  segments: Segment[]
  /** Id of the new second half. */
  newId: string
}

/**
 * Split a line at a character offset in its text (the caret). With word
 * timings the cut snaps to the nearest word boundary and uses real times;
 * without them, time is divided in proportion to the text. Pass `rightId` to
 * keep the result deterministic (React may run state updaters twice).
 */
export function splitAt(segs: Segment[], id: string, offset: number, rightId = newId()): SplitResult | null {
  const i = indexOf(segs, id)
  if (i < 0) return null
  const s = segs[i]

  if (s.words && s.words.length > 1) {
    // Character offset where each word ends in the joined, trimmed text.
    const lead = s.words[0].text.length - s.words[0].text.trimStart().length
    let pos = -lead
    let best = -1
    let bestDist = Infinity
    for (let k = 0; k < s.words.length - 1; k++) {
      pos += s.words[k].text.length
      const d = Math.abs(pos - offset)
      if (d < bestDist) {
        bestDist = d
        best = k
      }
    }
    if (best < 0) return null
    const a = s.words.slice(0, best + 1)
    const b = s.words.slice(best + 1)
    const left: Segment = { ...s, text: joinWords(a), end: a[a.length - 1].end, words: a }
    const right: Segment = { id: rightId, text: joinWords(b), start: b[0].start, end: s.end, words: b, speaker: s.speaker }
    return { segments: replaceAt(segs, i, 1, left, right), newId: right.id }
  }

  const head = s.text.slice(0, offset).trim()
  const tail = s.text.slice(offset).trim()
  if (!head || !tail) return null
  const cut = s.start + (s.end - s.start) * (offset / s.text.length)
  const left: Segment = { ...s, text: head, end: cut, words: undefined }
  const right: Segment = { id: rightId, text: tail, start: cut, end: s.end, speaker: s.speaker }
  return { segments: replaceAt(segs, i, 1, left, right), newId: right.id }
}

/** Join a line with the one after it. */
export function mergeWithNext(segs: Segment[], id: string): Segment[] {
  const i = indexOf(segs, id)
  if (i < 0 || i >= segs.length - 1) return segs
  const a = segs[i]
  const b = segs[i + 1]
  let words: Word[] | undefined
  let text: string
  if (a.words?.length && b.words?.length) {
    words = [...a.words, ...b.words]
    text = joinWords(words)
  } else {
    text = `${a.text} ${b.text}`.trim()
  }
  return replaceAt(segs, i, 2, { ...a, text, end: Math.max(a.end, b.end), words })
}

export function remove(segs: Segment[], id: string): Segment[] {
  const i = indexOf(segs, id)
  return i < 0 ? segs : replaceAt(segs, i, 1)
}

/**
 * Change a line's start and end. Times are kept inside the neighbouring lines
 * (no overlaps) and at least MIN_SEGMENT long; word times are clamped inside.
 */
export function setTimes(segs: Segment[], id: string, start: number, end: number, duration = Infinity): Segment[] {
  const i = indexOf(segs, id)
  if (i < 0) return segs
  const s = segs[i]
  const lo = i > 0 ? segs[i - 1].end : 0
  const hi = i < segs.length - 1 ? segs[i + 1].start : duration
  let a = Math.max(lo, Math.min(start, hi - MIN_SEGMENT))
  let b = Math.min(hi, Math.max(end, a + MIN_SEGMENT))
  if (b - a < MIN_SEGMENT - 1e-9) {
    a = lo
    b = Math.max(hi, lo + MIN_SEGMENT)
  }
  if (a === s.start && b === s.end) return segs
  const words = s.words?.map((w) => {
    const ws = Math.min(Math.max(w.start, a), b)
    return { ...w, start: ws, end: Math.min(Math.max(w.end, ws), b) }
  })
  return replaceAt(segs, i, 1, { ...s, start: a, end: b, words })
}

/** Move a whole line by `delta` seconds without changing its length. */
export function moveBy(segs: Segment[], id: string, delta: number, duration = Infinity): Segment[] {
  const i = indexOf(segs, id)
  if (i < 0) return segs
  const s = segs[i]
  const lo = i > 0 ? segs[i - 1].end : 0
  const hi = i < segs.length - 1 ? segs[i + 1].start : duration
  const len = s.end - s.start
  const start = Math.max(lo, Math.min(s.start + delta, hi - len))
  const d = start - s.start
  if (!d) return segs
  const words = s.words?.map((w) => ({ ...w, start: w.start + d, end: w.end + d }))
  return replaceAt(segs, i, 1, { ...s, start, end: start + len, words })
}

/** Bounded undo/redo stacks of whole segment lists (they're immutable, so this is cheap). */
export class History<T = Segment[]> {
  private past: T[] = []
  private future: T[] = []
  private limit: number
  private same: (a: T, b: T) => boolean
  /** `same` tells a repeated push of one state from a new one (identity by default). */
  constructor(limit = 200, same: (a: T, b: T) => boolean = Object.is) {
    this.limit = limit
    this.same = same
  }

  /** Record the state before an edit. */
  push(before: T) {
    const last = this.past[this.past.length - 1]
    if (last !== undefined && this.same(last, before)) return
    this.past.push(before)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }
  undo(current: T): T | null {
    const prev = this.past.pop()
    if (!prev) return null
    this.future.push(current)
    return prev
  }
  redo(current: T): T | null {
    const next = this.future.pop()
    if (!next) return null
    this.past.push(current)
    return next
  }
  clear() {
    this.past = []
    this.future = []
  }
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
}

/** Times a dragged edge of line `id` can snap to: its own word boundaries and its neighbours' edges. */
export function snapPoints(segs: Segment[], id: string): number[] {
  const i = indexOf(segs, id)
  if (i < 0) return []
  const s = segs[i]
  const points = s.words?.flatMap((w) => [w.start, w.end]) ?? []
  if (i > 0) points.push(segs[i - 1].end)
  if (i < segs.length - 1) points.push(segs[i + 1].start)
  return points
}

/** The nearest point within `tolerance` seconds of t, or t itself. */
export function snapTo(t: number, points: number[], tolerance: number): number {
  let best = t
  let dist = tolerance
  for (const p of points) {
    const d = Math.abs(p - t)
    if (d <= dist) {
      best = p
      dist = d
    }
  }
  return best
}
