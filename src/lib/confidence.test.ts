import { describe, expect, it } from 'vitest'
import { markChecked, nextUnsure, unsureWords, wordConfidence, wordCore } from './confidence'
import type { Segment } from './types'

describe('wordConfidence', () => {
  it('averages the tokens that spell each word', () => {
    // " Hello there, Kubernetes" as tokens: " Hello", " there", ",", " Kub", "ern", "etes"
    const text = ' Hello there, Kubernetes'
    const pieces = [' Hello', ' there', ',', ' Kub', 'ern', 'etes']
    const probs = [0.99, 0.9, 0.95, 0.4, 0.2, 0.3]
    let end = 0
    const tokens = pieces.map((t, i) => ({ end: (end += t.length), p: probs[i] }))
    expect(wordConfidence([{ text: ' Hello' }, { text: ' there,' }, { text: ' Kubernetes' }], text, tokens)).toEqual([0.99, 0.925, 0.3])
  })
  it('gives undefined to a word it cannot find', () => {
    expect(wordConfidence([{ text: ' a' }, { text: ' zebra' }], ' a b', [{ end: 2, p: 0.9 }, { end: 4, p: 0.8 }])).toEqual([0.9, undefined])
  })
  it('copes with a token that spans two words (CJK)', () => {
    const tokens = [
      { end: 2, p: 0.8 },
      { end: 3, p: 0.4 },
    ]
    expect(wordConfidence([{ text: '你' }, { text: '好吗' }], '你好吗', tokens)).toEqual([0.8, 0.6])
  })
})

describe('wordCore', () => {
  it('leaves out punctuation and spaces at the ends', () => {
    const t = 'So, "connection," then'
    expect(wordCore(t, 3, 17)).toEqual({ from: 5, to: 15 })
    expect(t.slice(5, 15)).toBe('connection')
    expect(wordCore(t, 0, 3)).toEqual({ from: 0, to: 2 })
    expect(wordCore('...', 0, 3)).toEqual({ from: 0, to: 3 })
  })
})

const seg = (id: string, words: [string, number, number, number?][]): Segment => ({
  id,
  start: words[0][1],
  end: words.at(-1)![2],
  text: words.map((w) => w[0]).join(''),
  words: words.map(([text, start, end, confidence]) => ({ text, start, end, confidence })),
})

describe('unsure words', () => {
  const segs = [
    seg('a', [
      ['So', 0, 0.3, 0.98],
      [' kubectl', 0.4, 1, 0.31],
    ]),
    seg('b', [
      [' fine', 2, 2.5],
      [' Grafana', 3, 3.6, 0.45],
    ]),
  ]
  it('lists words below the threshold, in order', () => {
    expect(unsureWords(segs).map((u) => [u.id, u.index])).toEqual([
      ['a', 1],
      ['b', 1],
    ])
  })
  it('steps forward and back, wrapping around', () => {
    const list = unsureWords(segs)
    expect(nextUnsure(list, 0, 1)?.start).toBe(0.4)
    expect(nextUnsure(list, 0.4, 1)?.start).toBe(3)
    expect(nextUnsure(list, 3, 1)?.start).toBe(0.4)
    expect(nextUnsure(list, 3, -1)?.start).toBe(0.4)
    expect(nextUnsure(list, 0.4, -1)?.start).toBe(3)
  })
  it('marks a word as checked', () => {
    const next = markChecked(segs, 'b', 1)
    expect(unsureWords(next).map((u) => u.id)).toEqual(['a'])
    expect(markChecked(next, 'b', 0)).toBe(next)
  })
})
