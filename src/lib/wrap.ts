/**
 * Break text into display lines of at most `maxChars`. Two-line cues are
 * balanced (the break nearest the middle, preferring punctuation), which reads
 * better than filling the top line. May return more than `maxLines` lines when
 * the text simply doesn't fit; checkSegment reports that.
 */
export function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= maxChars || !t.includes(' ')) return [t]

  if (maxLines >= 2 && t.length <= maxChars * 2) {
    let best = -1
    let bestScore = Infinity
    for (let i = t.indexOf(' '); i >= 0; i = t.indexOf(' ', i + 1)) {
      const a = i
      const b = t.length - i - 1
      if (a > maxChars || b > maxChars) continue
      const punct = /[,.;:!?]$/.test(t.slice(0, i)) ? 0.6 : 1
      const score = Math.abs(a - b) * punct
      if (score < bestScore) {
        bestScore = score
        best = i
      }
    }
    if (best >= 0) return [t.slice(0, best), t.slice(best + 1)]
  }

  // Greedy fill for anything longer.
  const lines: string[] = []
  let line = ''
  for (const w of t.split(' ')) {
    if (line && line.length + 1 + w.length > maxChars) {
      lines.push(line)
      line = w
    } else line = line ? `${line} ${w}` : w
  }
  if (line) lines.push(line)
  return lines
}

/** True if text fits the line rules once wrapped. */
export const fitsLines = (text: string, maxChars: number, maxLines: number) =>
  wrapLines(text, maxChars, maxLines).length <= maxLines
