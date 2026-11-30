import { newId } from './segments'
import type { Segment, SubtitleRules } from './types'
import { groupWords } from './words'
import { wrapLines } from './wrap'

export { wrapLines }

/** Counted the way viewers see it: line breaks don't count. */
const chars = (t: string) => t.replace(/\s+/g, ' ').trim().length

export type IssueKind = 'lines' | 'short' | 'long' | 'fast'

export interface Issue {
  kind: IssueKind
  message: string
}

export function checkSegment(s: Segment, r: SubtitleRules): Issue[] {
  const issues: Issue[] = []
  const n = chars(s.text)
  const dur = s.end - s.start
  const lines = wrapLines(s.text, r.maxCharsPerLine, r.maxLines).length
  if (lines > r.maxLines) issues.push({ kind: 'lines', message: `Needs ${lines} lines (max ${r.maxLines} × ${r.maxCharsPerLine} characters)` })
  // A few hundredths short is invisible to viewers; don't nag about it.
  if (dur < r.minDuration - 0.05) issues.push({ kind: 'short', message: `On screen ${dur.toFixed(2)} s (min ${r.minDuration} s)` })
  if (dur > r.maxDuration + 1e-6) issues.push({ kind: 'long', message: `On screen ${dur.toFixed(1)} s (max ${r.maxDuration} s)` })
  const cps = dur > 0 ? n / dur : Infinity
  if (cps > r.maxCps + 1e-6) issues.push({ kind: 'fast', message: `${Math.round(cps)} characters per second (max ${r.maxCps})` })
  return issues
}

/** Issues per line id, only for lines that have any. */
export function checkAll(segments: Segment[], r: SubtitleRules): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>()
  for (const s of segments) {
    const issues = checkSegment(s, r)
    if (issues.length) out.set(s.id, issues)
  }
  return out
}

/**
 * Fix lines that break the rules while keeping everything else as the user
 * left it: split lines that are too long (at word timings when available),
 * then give lines that are too short or too fast more time from the silence
 * around them, without overlapping neighbours.
 */
export function fixSegments(segments: Segment[], r: SubtitleRules, duration = Infinity): Segment[] {
  // A little under the hard limit, so each piece still wraps into maxLines.
  const maxChars = Math.floor(r.maxCharsPerLine * r.maxLines * 0.9)
  let changed = false

  // 1. Split overlong lines.
  const split: Segment[] = []
  for (const s of segments) {
    const tooLong = wrapLines(s.text, r.maxCharsPerLine, r.maxLines).length > r.maxLines || s.end - s.start > r.maxDuration
    if (!tooLong) {
      split.push(s)
      continue
    }
    const parts = s.words?.length ? groupWords(s.words, r) : splitByText(s, maxChars)
    if (parts.length > 1) {
      parts[0] = { ...parts[0], id: s.id }
      changed = true
    }
    split.push(...(parts.length > 1 ? parts : [s]))
  }

  // 2. Extend lines that are on screen too briefly to read.
  const out = split.slice()
  for (let i = 0; i < out.length; i++) {
    const s = out[i]
    const need = Math.min(r.maxDuration, Math.max(r.minDuration, chars(s.text) / r.maxCps))
    const dur = s.end - s.start
    if (dur >= need - 1e-6) continue
    const hi = i < out.length - 1 ? out[i + 1].start : duration
    const lo = i > 0 ? out[i - 1].end : 0
    let end = Math.min(hi, s.start + need)
    let start = s.start
    if (end - start < need) start = Math.max(lo, end - need)
    if (end > s.end + 1e-6 || start < s.start - 1e-6) {
      end = Math.max(end, s.end)
      out[i] = { ...s, start, end }
      changed = true
    }
  }
  return changed ? out : segments
}

/** Split a line without word timings into ≤ maxChars pieces, timed by length. */
function splitByText(s: Segment, maxChars: number): Segment[] {
  const pieces = wrapLines(s.text, maxChars, 1)
  if (pieces.length < 2) return [s]
  const total = pieces.reduce((n, p) => n + p.length, 0)
  let t = s.start
  return pieces.map((text, i) => {
    const d = ((s.end - s.start) * text.length) / total
    const seg: Segment = { id: i === 0 ? s.id : newId(), text, start: t, end: i === pieces.length - 1 ? s.end : t + d }
    t += d
    return seg
  })
}
