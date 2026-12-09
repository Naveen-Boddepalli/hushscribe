import { afterEach, describe, expect, it } from 'vitest'
import { TRANSLATION_LANGUAGES, opusRoute, planTranslation, translatedSegments } from './translate'
import type { Segment } from './types'

const g = globalThis as Record<string, unknown>
afterEach(() => {
  delete g.Translator
})

describe('opusRoute', () => {
  it('uses one model to or from English', () => {
    expect(opusRoute('fr', 'en')).toEqual([{ repo: 'Xenova/opus-mt-fr-en' }])
    expect(opusRoute('en', 'hi')).toEqual([{ repo: 'Xenova/opus-mt-en-hi' }])
  })

  it('adds the target token multi-target models need', () => {
    expect(opusRoute('en', 'zh')).toEqual([{ repo: 'Xenova/opus-mt-en-zh', prefix: '>>cmn_Hans<< ' }])
    expect(opusRoute('en', 'pt')).toEqual([{ repo: 'Xenova/opus-mt-en-ROMANCE', prefix: '>>pt<< ' }])
    expect(opusRoute('pt', 'en')).toEqual([{ repo: 'Xenova/opus-mt-ROMANCE-en' }])
  })

  it('prefers a direct model between two other languages', () => {
    expect(opusRoute('es', 'fr')).toEqual([{ repo: 'Xenova/opus-mt-es-fr' }])
  })

  it('goes through English when there is no direct model', () => {
    expect(opusRoute('ja', 'de')).toEqual([{ repo: 'Xenova/opus-mt-ja-en' }, { repo: 'Xenova/opus-mt-en-de' }])
  })

  it('has no route for pairs it cannot do', () => {
    expect(opusRoute('en', 'ja')).toBeNull()
    expect(opusRoute('te', 'en')).toBeNull()
    expect(opusRoute('ta', 'fr')).toBeNull()
    expect(opusRoute('fr', 'fr')).toBeNull()
  })
})

describe('planTranslation', () => {
  it("uses the browser's translator when it has the pair", async () => {
    g.Translator = { availability: async () => 'downloadable' }
    expect(await planTranslation('en', 'ja')).toEqual({ engine: 'browser', ready: false })
    g.Translator = { availability: async () => 'available' }
    expect(await planTranslation('en', 'ja')).toEqual({ engine: 'browser', ready: true })
  })

  it('falls back to Opus-MT, or nothing', async () => {
    g.Translator = { availability: async () => 'unavailable' }
    expect(await planTranslation('fr', 'en')).toEqual({ engine: 'opus', models: [{ repo: 'Xenova/opus-mt-fr-en' }] })
    expect(await planTranslation('en', 'ja')).toEqual({ engine: 'none' })
    delete g.Translator
    expect(await planTranslation('de', 'en')).toEqual({ engine: 'opus', models: [{ repo: 'Xenova/opus-mt-de-en' }] })
    expect(await planTranslation('en', 'en')).toEqual({ engine: 'none' })
  })
})

describe('translatedSegments', () => {
  const segs: Segment[] = [
    { id: 'a', start: 0, end: 2, text: 'Hello there', speaker: 's1', words: [{ text: 'Hello', start: 0, end: 1 }, { text: ' there', start: 1, end: 2 }] },
    { id: 'b', start: 2.5, end: 4, text: 'Bye' },
  ]

  it('keeps times and speakers and spreads new words over the line', () => {
    const out = translatedSegments(segs, ['  Hola   a todos ', 'Adiós'])
    expect(out[0]).toMatchObject({ id: 'a', start: 0, end: 2, text: 'Hola a todos', speaker: 's1' })
    expect(out[0].words?.map((w) => w.text.trim())).toEqual(['Hola', 'a', 'todos'])
    expect(out[0].words?.[0].start).toBe(0)
    expect(out[0].words?.at(-1)?.end).toBe(2)
    expect(out[1]).toMatchObject({ id: 'b', text: 'Adiós' })
    expect(out[1].speaker).toBeUndefined()
  })

  it('keeps an empty line empty', () => {
    expect(translatedSegments([segs[1]], [''])[0]).toEqual({ id: 'b', start: 2.5, end: 4, text: '' })
  })

  it('refuses a mismatched result', () => {
    expect(() => translatedSegments(segs, ['one'])).toThrow()
  })
})

describe('TRANSLATION_LANGUAGES', () => {
  it('lists English first, then by name, with no duplicates', () => {
    expect(TRANSLATION_LANGUAGES[0][0]).toBe('en')
    const codes = TRANSLATION_LANGUAGES.map(([c]) => c)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes).not.toContain('auto')
  })
})
