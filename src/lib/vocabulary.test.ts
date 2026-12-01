import { describe, expect, it } from 'vitest'
import { MAX_PROMPT_TOKENS, parseVocabulary, promptText, promptTokens } from './vocabulary'

describe('custom vocabulary', () => {
  it('splits on lines, commas and semicolons, dropping blanks and repeats', () => {
    expect(parseVocabulary('Hushscribe, ONNX\n  Ana   Lopez ;\n\nonnx,')).toEqual(['Hushscribe', 'ONNX', 'Ana Lopez'])
    expect(parseVocabulary('  \n , ')).toEqual([])
  })

  it('reads like a sentence that came before', () => {
    expect(promptText(['Hushscribe', 'ONNX'])).toBe(' Hushscribe, ONNX.')
    expect(promptText([])).toBe('')
  })

  it('wraps the prompt in Whisper start tokens and keeps the end of long prompts', () => {
    const ids = { startOfPrev: 1, startOfTranscript: 2, language: 3, task: 4 }
    expect(promptTokens([10, 11], ids)).toEqual([1, 10, 11, 2, 3, 4])
    const long = Array.from({ length: 300 }, (_, i) => i + 100)
    const out = promptTokens(long, ids)
    expect(out).toHaveLength(MAX_PROMPT_TOKENS + 4)
    expect(out[1]).toBe(long[300 - MAX_PROMPT_TOKENS])
  })
})
