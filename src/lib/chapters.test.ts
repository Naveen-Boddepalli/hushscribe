import { describe, expect, it } from 'vitest'
import { chapterBreaks, chapterCount, chapterLines, chaptersText, keywordTitles, sampleText } from './chapters'
import type { Segment } from './types'

/** `n` lines of `len` seconds each, one after another, starting at `t0`. */
function lines(n: number, len: number, t0 = 0, text = (i: number) => `line ${i}`): Segment[] {
  return Array.from({ length: n }, (_, i) => ({ id: `s${t0}-${i}`, start: t0 + i * len, end: t0 + (i + 1) * len - 0.2, text: text(i) }))
}

/** A unit vector along axis `k` with a little noise, standing in for a sentence embedding on topic `k`. */
function topic(k: number, seed: number, dims = 8): number[] {
  const v = Array.from({ length: dims }, (_, d) => (d === k ? 1 : 0.15 * Math.sin(seed * 13.7 + d * 3.1)))
  const n = Math.hypot(...v)
  return v.map((x) => x / n)
}

describe('chapterCount', () => {
  it('has no chapters for short recordings', () => {
    expect(chapterCount(60)).toBe(0)
    expect(chapterCount(119)).toBe(0)
  })
  it('gives at least 3 (YouTube needs 3) and at most 12', () => {
    expect(chapterCount(120)).toBe(3)
    expect(chapterCount(20 * 60)).toBe(4)
    expect(chapterCount(5 * 3600)).toBe(12)
  })
})

describe('chapterBreaks', () => {
  it('cuts where the topic changes', () => {
    // 3 topics of 4 minutes each, 5-second lines.
    const segs = lines(144, 5)
    const vecs = segs.map((_, i) => topic(Math.floor(i / 48), i))
    const breaks = chapterBreaks(segs, vecs, 720)
    expect(breaks).toEqual([48, 96])
  })

  it('finds the change even when it falls off a round number', () => {
    const segs = lines(150, 4)
    const vecs = segs.map((_, i) => topic(i < 37 ? 0 : i < 101 ? 1 : 2, i))
    expect(chapterBreaks(segs, vecs, 600)).toEqual([37, 101])
  })

  it('prefers a long pause when similarity gives no answer', () => {
    const segs = lines(60, 4)
    // Move everything from line 40 on 6 s later: a long pause before line 40.
    for (let i = 40; i < segs.length; i++) {
      segs[i] = { ...segs[i], start: segs[i].start + 6, end: segs[i].end + 6 }
    }
    const vecs = segs.map(() => topic(0, 1))
    expect(chapterBreaks(segs, vecs, 250)).toContain(40)
  })

  it('keeps chapters apart and away from the ends', () => {
    const segs = lines(300, 2)
    const vecs = segs.map((_, i) => topic(i % 2, i)) // changes every line: no real structure
    const breaks = chapterBreaks(segs, vecs, 600)
    const starts = [0, ...breaks.map((i) => segs[i].start), 600]
    for (let k = 1; k < starts.length; k++) expect(starts[k] - starts[k - 1]).toBeGreaterThanOrEqual(30)
  })

  it('returns nothing for short recordings or mismatched input', () => {
    const segs = lines(20, 5)
    expect(chapterBreaks(segs, segs.map((_, i) => topic(0, i)), 100)).toEqual([])
    expect(chapterBreaks(segs, [], 600)).toEqual([])
  })
})

describe('chapterLines', () => {
  it('splits lines at the breaks', () => {
    const segs = lines(6, 1)
    expect(chapterLines(segs, [2, 5]).map((c) => c.length)).toEqual([2, 3, 1])
  })
})

describe('keywordTitles', () => {
  it('names each chapter after the words that set it apart', () => {
    const titles = keywordTitles([
      'we talked about the budget and the budget for marketing',
      'then we talked about hiring and the interview process for hiring',
      'finally we talked about the launch date and the launch party',
    ])
    expect(titles[0]).toMatch(/^Budget/)
    expect(titles[1]).toMatch(/^Hiring/)
    expect(titles[2]).toMatch(/^Launch/)
    expect(titles.join(' ')).not.toMatch(/Talked|The\b/)
  })

  it('skips common words, merges plurals and favours longer words', () => {
    const titles = keywordTitles([
      'boil the pasta and stir the sauce with garlic',
      'the striker scored a goal and both teams began with two goals each',
      'the telescope looked at galaxies with astronomers',
    ])
    expect(titles[1]).toMatch(/^Goal/)
    expect(titles.join(' ')).not.toMatch(/\b(And|With|Both|Began|The)\b/)
  })

  it('falls back to a numbered part', () => {
    expect(keywordTitles(['same words', 'same words'])).toEqual(['Part 1', 'Part 2'])
  })
})

describe('chaptersText', () => {
  it('writes YouTube chapter lines', () => {
    expect(chaptersText([{ start: 0, title: 'Intro' }, { start: 75, title: 'Pricing' }, { start: 3725, title: 'Q&A' }])).toBe('0:00 Intro\n1:15 Pricing\n1:02:05 Q&A')
  })
})

describe('sampleText', () => {
  it('keeps everything that fits', () => {
    expect(sampleText(lines(3, 1, 0, (i) => `Line ${i}.`), 100)).toBe('Line 0. Line 1. Line 2.')
  })
  it('keeps lines from across the whole span when it has to cut', () => {
    const out = sampleText(lines(100, 1, 0, (i) => `L${String(i).padStart(2, '0')}.`), 60)
    expect(out.length).toBeLessThanOrEqual(60)
    expect(out.startsWith('L00.')).toBe(true)
    expect(out).toMatch(/L[5-9]\d\./)
  })
})
