import { describe, expect, it } from 'vitest'
import { normalizeWords, wordErrorRate } from './wer'

describe('word error rate', () => {
  it('ignores case and punctuation', () => {
    expect(normalizeWords("Hello, World! It's 3 o'clock — café.")).toEqual(['hello', 'world', 'its', '3', 'oclock', 'café'])
    expect(wordErrorRate('Hello, world.', 'hello world').wer).toBe(0)
  })

  it('counts substitutions, deletions and insertions', () => {
    const r = wordErrorRate('the cat sat on the mat', 'the bat sat on mat today')
    expect(r.wer).toBe(3 / 6)
    expect(r.substitutions + r.deletions + r.insertions).toBe(3)
    expect(wordErrorRate('a b c d', 'a c d')).toMatchObject({ deletions: 1, substitutions: 0, insertions: 0 })
    expect(wordErrorRate('a b', 'a b c')).toMatchObject({ insertions: 1, substitutions: 0, deletions: 0 })
    expect(wordErrorRate('a b c', 'a x c')).toMatchObject({ substitutions: 1, wer: 1 / 3 })
  })

  it('handles empty sides', () => {
    expect(wordErrorRate('', '').wer).toBe(0)
    expect(wordErrorRate('', 'extra').wer).toBe(1)
    expect(wordErrorRate('two words', '').wer).toBe(1)
  })
})
