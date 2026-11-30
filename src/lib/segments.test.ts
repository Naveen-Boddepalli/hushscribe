import { describe, expect, it } from 'vitest'
import { dropRepeats } from './segments'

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
