import { newId, type RawChunk } from './segments'
import type { Segment, SubtitleRules, Word } from './types'
import { fitsLines } from './wrap'

/** Whisper word chunks → words on the file's timeline (seconds). */
export function wordsFromChunks(raw: RawChunk[], offset: number, chunkEnd: number): Word[] {
  const out: Word[] = []
  for (const r of raw) {
    if (!r.text.trim()) continue
    const start = Math.min(chunkEnd, offset + (r.timestamp[0] ?? 0))
    const end = Math.min(chunkEnd, offset + (r.timestamp[1] ?? r.timestamp[0] ?? chunkEnd - offset))
    out.push({ text: r.text, start, end: Math.max(start, end), ...(r.confidence !== undefined ? { confidence: r.confidence } : null) })
  }
  return out
}

/** Text of a run of words, keeping the model's own spacing (none for CJK). */
export const joinWords = (words: Word[]) => words.map((w) => w.text).join('').trim()

const endsSentence = (t: string) => /[.!?。！？…]["')\]]*\s*$/.test(t)
const endsClause = (t: string) => /[,;:，、；：]["')\]]*\s*$/.test(t)

export function makeSegment(words: Word[]): Segment {
  return { id: newId(), start: words[0].start, end: words[words.length - 1].end, text: joinWords(words), words }
}

/**
 * Group words into subtitle-sized lines: break after a sentence, at a pause,
 * and before a line would exceed the character or duration limit (preferring
 * a comma in the last two thirds of the line when it must break mid-sentence).
 */
export function groupWords(words: Word[], rules: SubtitleRules, pauseSeconds = 0.8): Segment[] {
  const out: Segment[] = []
  let cur: Word[] = []

  for (const w of words) {
    if (cur.length) {
      const prev = cur[cur.length - 1]
      const tooLong =
        !fitsLines(joinWords([...cur, w]), rules.maxCharsPerLine, rules.maxLines) || w.end - cur[0].start > rules.maxDuration
      if (endsSentence(prev.text) || w.start - prev.end >= pauseSeconds) {
        out.push(makeSegment(cur))
        cur = []
      } else if (tooLong) {
        let k = -1
        for (let i = cur.length - 2; i >= Math.floor(cur.length / 3); i--) {
          if (endsClause(cur[i].text)) {
            k = i
            break
          }
        }
        if (k >= 0) {
          out.push(makeSegment(cur.slice(0, k + 1)))
          cur = cur.slice(k + 1)
        } else {
          out.push(makeSegment(cur))
          cur = []
        }
      }
    }
    cur.push(w)
  }
  if (cur.length) out.push(makeSegment(cur))
  return out
}

const normTok = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Keep word timings in step with edited text. Unchanged words keep their
 * times (matched by longest common subsequence); new or changed words share
 * the time between their neighbours in proportion to their length.
 */
export function retextWords(words: Word[], text: string, start: number, end: number): Word[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  const spaced = (t: string, i: number) => (i === 0 && !words[0]?.text.startsWith(' ') ? t : ` ${t}`)

  // LCS table over normalised tokens.
  const a = words.map((w) => normTok(w.text))
  const b = tokens.map(normTok)
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] && a[i] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])

  const out: Array<Word | null> = new Array(tokens.length).fill(null)
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j] && a[i]) {
      // Same word: keep its times, and how sure Whisper was if it's spelled exactly the same.
      const same = words[i].text.trim() === tokens[j]
      out[j] = { text: spaced(tokens[j], j), start: words[i].start, end: words[i].end, ...(same && words[i].confidence !== undefined ? { confidence: words[i].confidence } : null) }
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }

  // Fill unmatched runs between known neighbours.
  for (let j = 0; j < tokens.length; ) {
    if (out[j]) {
      j++
      continue
    }
    let k = j
    while (k < tokens.length && !out[k]) k++
    const from = j > 0 ? out[j - 1]!.end : start
    const to = k < tokens.length ? out[k]!.start : end
    const lens = tokens.slice(j, k).map((t) => t.length + 1)
    const total = lens.reduce((x, y) => x + y, 0)
    let t = from
    for (let m = j; m < k; m++) {
      const d = ((Math.max(to, from) - from) * lens[m - j]) / total
      out[m] = { text: spaced(tokens[m], m), start: t, end: t + d }
      t += d
    }
    j = k
  }
  return out as Word[]
}
