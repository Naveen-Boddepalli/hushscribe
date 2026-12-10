import type { RawChunk } from './segments'

/**
 * Timing words for models that only return text (Moonshine).
 *
 * The text of a short stretch of speech is shared out over the parts of it
 * that Silero heard as speech, in proportion to each word's length, so pauses
 * fall between words rather than inside them. On phrase-sized chunks this
 * lands within a few hundred milliseconds, enough for following playback,
 * clicking a word, and cutting at line breaks.
 */

/** Words as Whisper's chunks spell them: every word after the first keeps its leading space. */
export function splitWords(text: string): string[] {
  return text.trim().match(/\s*\S+/g) ?? []
}

/** How long a word takes to say, roughly: its letters, a little for each space or mark, at least two. */
const weight = (w: string) => Math.max(2, w.trim().length + 0.6)

/**
 * Place `text` over `speech`: sorted, non-overlapping [start, end) intervals
 * in seconds from the start of the chunk. With no speech intervals, the whole
 * [0, length) is used.
 */
export function spreadWords(text: string, speech: readonly [number, number][], length: number): RawChunk[] {
  const words = splitWords(text)
  if (!words.length) return []
  const spans = speech.filter(([s, e]) => e > s)
  if (!spans.length) spans.push([0, Math.max(length, 0.01)])
  const spoken = spans.reduce((a, [s, e]) => a + e - s, 0)

  /** The interval holding speech-time t, and the real time it maps to. */
  const at = (t: number) => {
    let left = t
    for (let i = 0; i < spans.length; i++) {
      const [s, e] = spans[i]
      if (left <= e - s + 1e-9 || i === spans.length - 1) return { i, time: Math.min(e, s + left) }
      left -= e - s
    }
    return { i: spans.length - 1, time: spans[spans.length - 1][1] }
  }

  const total = words.reduce((a, w) => a + weight(w), 0)
  const out: RawChunk[] = []
  let acc = 0
  for (const w of words) {
    const from = (acc / total) * spoken
    acc += weight(w)
    const to = (acc / total) * spoken
    // Map just inside the word, so a word ending exactly at a pause stays before it.
    const a = at(from + 1e-6)
    const b = at(Math.max(from + 1e-6, to - 1e-6))
    let start = a.time
    let end = b.time
    if (a.i !== b.i) {
      // A word doesn't stretch over a pause: keep it in the interval holding more of it.
      const firstEnd = spans[a.i][1]
      const lastStart = spans[b.i][0]
      if (firstEnd - start >= end - lastStart) end = firstEnd
      else start = lastStart
    }
    out.push({ text: w, timestamp: [round(start), round(Math.max(start, end))] })
  }
  return out
}

const round = (t: number) => Math.round(t * 1000) / 1000
