import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, type Word } from './types'
import { groupWords, joinWords, retextWords, wordsFromChunks } from './words'
import { wrapLines } from './wrap'

/** Words spaced 0.3 s apart, 0.25 s long, starting at t0. */
function words(text: string, t0 = 0, step = 0.3): Word[] {
  return text.split(' ').map((w, i) => ({ text: ` ${w}`, start: t0 + i * step, end: t0 + i * step + 0.25 }))
}

describe('wordsFromChunks', () => {
  it('offsets, clamps and skips empty words', () => {
    const w = wordsFromChunks(
      [
        { text: ' Hi', timestamp: [0, 0.4] },
        { text: ' ', timestamp: [0.4, 0.5] },
        { text: ' there', timestamp: [0.5, null] },
      ],
      10,
      12,
    )
    expect(w).toEqual([
      { text: ' Hi', start: 10, end: 10.4 },
      { text: ' there', start: 10.5, end: 10.5 },
    ])
  })
})

describe('groupWords', () => {
  it('breaks after each sentence', () => {
    const segs = groupWords(words('Hello there. How are you? Fine.'), DEFAULT_RULES)
    expect(segs.map((s) => s.text)).toEqual(['Hello there.', 'How are you?', 'Fine.'])
    expect(segs[1].start).toBeCloseTo(0.6)
    expect(segs[1].end).toBeCloseTo(1.45)
  })

  it('breaks at a pause', () => {
    const w = [...words('one two'), ...words('three four', 3)]
    expect(groupWords(w, DEFAULT_RULES).map((s) => s.text)).toEqual(['one two', 'three four'])
  })

  it('keeps lines within the character limit, preferring a comma', () => {
    const rules = { ...DEFAULT_RULES, maxCharsPerLine: 20, maxLines: 1 }
    const segs = groupWords(words('we went to the shop, then we walked all the way home'), rules)
    expect(segs[0].text).toBe('we went to the shop,')
    for (const s of segs) expect(s.text.length).toBeLessThanOrEqual(20)
    expect(segs.map((s) => s.text).join(' ')).toBe('we went to the shop, then we walked all the way home')
  })

  it('never makes a line that cannot wrap into the allowed lines', () => {
    // 84 characters, but no space falls at 42, so it needs 3 lines of 42.
    const text = 'You uploaded a recording to a server, waited, and hoped the company on the other end'
    const segs = groupWords(words(text, 0, 0.2), DEFAULT_RULES)
    expect(segs.length).toBeGreaterThan(1)
    for (const s of segs) expect(wrapLines(s.text, 42, 2).length).toBeLessThanOrEqual(2)
  })

  it('keeps lines within the duration limit', () => {
    const rules = { ...DEFAULT_RULES, maxDuration: 2 }
    const segs = groupWords(words('a b c d e f g h i j k l m n o p', 0, 0.5), rules)
    for (const s of segs) expect(s.end - s.start).toBeLessThanOrEqual(2)
  })

  it('joins words without spaces as-is (CJK)', () => {
    const w: Word[] = [
      { text: '你', start: 0, end: 0.2 },
      { text: '好', start: 0.2, end: 0.4 },
    ]
    expect(joinWords(w)).toBe('你好')
  })
})

describe('retextWords', () => {
  const w = words('the quick brown fox')

  it('keeps timings when only a word is fixed', () => {
    const r = retextWords(w, 'the quick brown box', 0, 1.15)
    expect(r.map((x) => x.text.trim())).toEqual(['the', 'quick', 'brown', 'box'])
    expect(r[1].start).toBe(w[1].start)
    expect(r[3].start).toBeGreaterThanOrEqual(w[2].end)
    expect(r[3].end).toBeCloseTo(1.15)
  })

  it('keeps how sure Whisper was only for words left exactly as they were', () => {
    const sure = w.map((x, i) => ({ ...x, confidence: [0.9, 0.3, 0.8, 0.2][i] }))
    const r = retextWords(sure, 'the Quick brown box', 0, 1.15)
    expect(r.map((x) => x.confidence)).toEqual([0.9, undefined, 0.8, undefined])
  })

  it('handles inserted and deleted words', () => {
    const r = retextWords(w, 'the very quick fox', 0, 1.15)
    expect(r.map((x) => x.text.trim())).toEqual(['the', 'very', 'quick', 'fox'])
    expect(r[0]).toEqual(w[0])
    expect(r[2].start).toBe(w[1].start)
    expect(r[3].start).toBe(w[3].start)
    expect(r[1].start).toBeCloseTo(w[0].end)
    expect(r[1].end).toBeCloseTo(w[1].start)
  })

  it('returns nothing for empty text', () => {
    expect(retextWords(w, '  ', 0, 1)).toEqual([])
  })
})
