import { describe, expect, it } from 'vitest'
import { fillerCuts, addCut, coverage, lineCut, toggleCut, cutAt, cutSegments, editedDuration, isCut, keptSlices, normalizeCuts, pauseCuts, restoreRange, toEdited, totalCut, wordSpan, wordsSpan } from './cuts'
import type { Segment } from './types'

const w = (text: string, start: number, end: number) => ({ text, start, end })
const line: Segment = {
  id: 'a',
  start: 0,
  end: 4,
  text: 'so um I think',
  words: [w('so', 0, 0.5), w(' um', 1, 1.4), w(' I', 2, 2.3), w(' think', 3, 4)],
}

describe('normalizeCuts', () => {
  it('sorts, clamps, joins overlaps and drops tiny cuts', () => {
    expect(normalizeCuts([{ start: 5, end: 6 }, { start: -1, end: 1 }, { start: 5.5, end: 7 }, { start: 9, end: 9.001 }, { start: 12, end: 8 }], 10)).toEqual([
      { start: 0, end: 1 },
      { start: 5, end: 7 },
      { start: 8, end: 10 },
    ])
  })
  it('adds and restores', () => {
    let c = addCut([], { start: 1, end: 3 })
    c = addCut(c, { start: 5, end: 6 })
    expect(totalCut(c)).toBe(3)
    expect(restoreRange(c, { start: 2, end: 5.5 })).toEqual([
      { start: 1, end: 2 },
      { start: 5.5, end: 6 },
    ])
  })
})

describe('time mapping', () => {
  const cuts = [
    { start: 1, end: 2 },
    { start: 4, end: 6 },
  ]
  it('moves times to the edited timeline', () => {
    expect(toEdited(cuts, 0.5)).toBe(0.5)
    expect(toEdited(cuts, 1.5)).toBe(1)
    expect(toEdited(cuts, 3)).toBe(2)
    expect(toEdited(cuts, 7)).toBe(4)
    expect(editedDuration(cuts, 10)).toBe(7)
  })
  it('finds the cut at a time and how much of a span is cut', () => {
    expect(cutAt(cuts, 4.5)).toEqual({ start: 4, end: 6 })
    expect(cutAt(cuts, 6)).toBeNull()
    expect(coverage(cuts, 0, 5)).toBe(2)
    expect(isCut(cuts, 3.5, 5)).toBe(true)
    expect(isCut(cuts, 0, 1.4)).toBe(false)
  })
})

describe('word spans', () => {
  it('takes the pause after a word with it', () => {
    expect(wordSpan(line.words!, 1)).toEqual({ start: 1, end: 2 })
    expect(wordSpan(line.words!, 3)).toEqual({ start: 3, end: 4 })
  })
  it('takes the whole line when every word goes', () => {
    expect(wordsSpan({ ...line, start: -0.2 }, 0, 3)).toEqual({ start: -0.2, end: 4 })
    expect(wordsSpan(line, 0, 1)).toEqual({ start: 0, end: 2 })
  })
})

describe('cutSegments', () => {
  it('ends a line at its last word left', () => {
    const [s] = cutSegments([line], [{ start: 3, end: 4 }])
    expect([s.text, s.end]).toEqual(['so um I', 2.3])
  })
  it('drops cut words and moves the rest', () => {
    const [s] = cutSegments([line], [wordSpan(line.words!, 1)])
    expect(s.text).toBe('so I think')
    expect(s.words!.map((x) => [x.start, x.end])).toEqual([
      [0, 0.5],
      [1, 1.3],
      [2, 3],
    ])
    expect([s.start, s.end]).toEqual([0, 3])
  })
  it('leaves out a line that is entirely cut, and lines without words by their times', () => {
    const plain: Segment = { id: 'b', start: 5, end: 6, text: 'Hello.' }
    const later: Segment = { id: 'c', start: 7, end: 8, text: 'Bye.' }
    const out = cutSegments([line, plain, later], [{ start: 0, end: 4 }, { start: 5, end: 6 }])
    expect(out.map((s) => [s.id, s.start, s.end])).toEqual([['c', 2, 3]])
  })
  it('returns the same segments when nothing is cut', () => {
    const segs = [line]
    expect(cutSegments(segs, [])).toBe(segs)
  })
})

describe('pauseCuts', () => {
  it('shortens long pauses, leading and trailing silence', () => {
    const segs: Segment[] = [
      { id: 'a', start: 3, end: 4, text: 'one', words: [w('one', 3, 4)] },
      { id: 'b', start: 4.5, end: 5, text: 'two', words: [w('two', 4.5, 5)] },
      { id: 'c', start: 8, end: 9, text: 'three', words: [w('three', 8, 9)] },
    ]
    expect(pauseCuts(segs, 12, 1, 0.4)).toEqual([
      { start: 0, end: 2.8 },
      { start: 5.2, end: 7.8 },
      { start: 9.2, end: 12 },
    ])
  })
})

describe('keptSlices', () => {
  const cuts = [
    { start: 1, end: 2 },
    { start: 2.5, end: 3 },
  ]
  it('splits a span around cuts, with edited times and fade flags', () => {
    expect(keptSlices(cuts, 0.5, 2.8)).toEqual([
      { start: 0.5, end: 1, to: 0.5, afterCut: false, beforeCut: true },
      { start: 2, end: 2.5, to: 1, afterCut: true, beforeCut: true },
    ])
    expect(keptSlices(cuts, 2.9, 3.5)).toEqual([{ start: 3, end: 3.5, to: 1.5, afterCut: true, beforeCut: false }])
    expect(keptSlices(cuts, 1.2, 1.8)).toEqual([])
    expect(keptSlices(cuts, 4, 5)).toEqual([{ start: 4, end: 5, to: 2.5, afterCut: false, beforeCut: false }])
  })
})

describe('toggleCut', () => {
  it('cuts the selected words, then puts them back', () => {
    // "so um I think": characters 3–5 are "um".
    const once = toggleCut([], [line], 0, 3, 5)
    expect(once).toEqual([{ start: 1, end: 2 }])
    expect(lineCut(once, line)).toBe('some')
    expect(toggleCut(once, [line], 0, 3, 5)).toEqual([])
  })
  it('cuts the whole line and the pause after it, and a line without words by its times', () => {
    const plain: Segment = { id: 'b', start: 5, end: 6, text: 'Hello.' }
    expect(toggleCut([], [line, plain], 0)).toEqual([{ start: 0, end: 5 }])
    expect(lineCut([{ start: 0, end: 5 }], line)).toBe('all')
    expect(toggleCut([], [line, plain], 1, 0, 2, 7)).toEqual([{ start: 5, end: 7 }])
    expect(toggleCut([{ start: 5, end: 7 }], [line, plain], 1, undefined, undefined, 7)).toEqual([])
  })
  it('takes the pause after a line when its last word is cut', () => {
    const next: Segment = { id: 'n', start: 4.5, end: 5, text: 'Yes.' }
    expect(toggleCut([], [line, next], 0, 9, 13)).toEqual([{ start: 3, end: 4.5 }])
  })
  it('puts one word back inside a cut line', () => {
    const cuts = toggleCut([{ start: 0, end: 4 }], [line], 0, 9, 13)
    expect(cuts).toEqual([{ start: 0, end: 3 }])
    expect(lineCut(cuts, line)).toBe('some')
  })
})

describe('filler cuts', () => {
  it('uses the existing word cut and keeps the original transcript', () => {
    const cuts = fillerCuts([line], [])
    expect(cuts).toEqual([{ start: 1, end: 2 }])
    expect(cutSegments([line], cuts)[0].text).toBe('so I think')
    expect(line.text).toBe('so um I think')
    expect(fillerCuts([line], cuts)).toEqual([])
  })

  it('accepts punctuation and stretched sounds, leaving ambiguous words and untimed text alone', () => {
    const words = ['Umm,', ' UH!', ' like', ' well', ' uh-huh', ' umbrella'].map((text, i) => w(text, i, i + 1))
    expect(fillerCuts([{ ...line, words }, { ...line, text: 'um', words: undefined }], [])).toEqual([
      { start: 0, end: 1 }, { start: 1, end: 2 },
    ])
  })
})
