// Word error rate, for the accuracy benchmark (e2e/bench.mjs). No imports, so the
// benchmark script (Node) can load this file directly.

/** Lowercase words with punctuation removed (keeps letters and digits in any script). */
export function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

export interface WerResult {
  wer: number
  substitutions: number
  deletions: number
  insertions: number
  /** Words in the reference. */
  words: number
}

/** Edit distance between word lists, split into substitutions, deletions and insertions. */
export function wordErrorRate(reference: string, hypothesis: string): WerResult {
  const r = normalizeWords(reference)
  const h = normalizeWords(hypothesis)
  // dp[j] holds [cost, subs, dels, ins] for r[0..i) vs h[0..j).
  type Cell = [number, number, number, number]
  let prev: Cell[] = Array.from({ length: h.length + 1 }, (_, j) => [j, 0, 0, j])
  for (let i = 1; i <= r.length; i++) {
    const cur: Cell[] = [[i, 0, i, 0]]
    for (let j = 1; j <= h.length; j++) {
      const same = r[i - 1] === h[j - 1]
      const diag = prev[j - 1]
      const up = prev[j]
      const left = cur[j - 1]
      const options: Cell[] = [
        [diag[0] + (same ? 0 : 1), diag[1] + (same ? 0 : 1), diag[2], diag[3]],
        [up[0] + 1, up[1], up[2] + 1, up[3]],
        [left[0] + 1, left[1], left[2], left[3] + 1],
      ]
      cur.push(options.reduce((a, b) => (b[0] < a[0] ? b : a)))
    }
    prev = cur
  }
  const [cost, substitutions, deletions, insertions] = prev[h.length]
  return { wer: r.length ? cost / r.length : h.length ? 1 : 0, substitutions, deletions, insertions, words: r.length }
}
