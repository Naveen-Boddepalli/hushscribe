import { describe, expect, it } from 'vitest'
import { dropRepeats, toSegments } from './segments'

describe('toSegments', () => {
  it('offsets timestamps, trims text, and fills a missing end', () => {
    const s = toSegments(
      [
        { timestamp: [0, 2], text: ' Hi ' },
        { timestamp: [2, null], text: 'there' },
        { timestamp: [5, 6], text: '  ' },
      ],
      30,
      40,
    )
    expect(s.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 30, end: 32, text: 'Hi' },
      { start: 32, end: 40, text: 'there' },
    ])
  })

  it('clamps times to the chunk end', () => {
    const [s] = toSegments([{ timestamp: [29, 31] , text: 'x' }], 0, 30)
    expect(s.end).toBe(30)
  })
})

describe('dropRepeats', () => {
  const seg = (text: string) => ({ id: text, start: 0, end: 1, text })
  it('removes back-to-back duplicates ignoring case and punctuation', () => {
    expect(dropRepeats([seg('Thank you.'), seg('thank you'), seg('Bye')]).map((s) => s.text)).toEqual([
      'Thank you.',
      'Bye',
    ])
  })
  it('checks against the previous chunk too', () => {
    expect(dropRepeats([seg('Okay.')], seg('okay'))).toEqual([])
  })
})
