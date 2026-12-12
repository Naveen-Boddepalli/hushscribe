import { afterEach, describe, expect, it, vi } from 'vitest'
import { actionItems, cleanTitle, parsePoints, planSummary, summarize, summaryMarkdown } from './summarize'
import type { Segment } from './types'

const g = globalThis as Record<string, unknown>
afterEach(() => {
  delete g.Summarizer
})

/** A stand-in Summarizer API that records what each summarizer type was asked. */
function fakeSummarizer(availability = 'available') {
  const asked: { type: string; length: string; text: string }[] = []
  const created: { type: string; length: string; outputLanguage?: string }[] = []
  g.Summarizer = {
    availability: vi.fn(async () => availability),
    create: vi.fn(async (o: { type: string; length: string; outputLanguage?: string }) => {
      created.push(o)
      return {
        inputQuota: 4000,
        summarize: async (text: string) => {
          asked.push({ type: o.type, length: o.length, text })
          return o.type === 'key-points' ? '- First point\n- Second point' : o.type === 'headline' ? '"A headline."' : `TLDR(${o.length})`
        },
        destroy: () => {},
      }
    }),
  }
  return { asked, created }
}

const seg = (i: number, text: string, len = 3): Segment => ({ id: `s${i}`, start: i * len, end: (i + 1) * len, text })

describe('parsePoints', () => {
  it('reads bullets and numbered lists', () => {
    expect(parsePoints('Here are the key points:\n- One\n* Two\n• Three\n4. Four\n5) Five')).toEqual(['One', 'Two', 'Three', 'Four', 'Five'])
  })
  it('splits a single paragraph into sentences', () => {
    expect(parsePoints('It works offline. Nothing is uploaded! Is it free? Yes.')).toEqual(['It works offline.', 'Nothing is uploaded!', 'Is it free?', 'Yes.'])
  })
  it('keeps at most 8', () => {
    expect(parsePoints(Array.from({ length: 12 }, (_, i) => `- p${i}`).join('\n'))).toHaveLength(8)
  })
})

describe('cleanTitle', () => {
  it('drops labels, quotes and the full stop', () => {
    expect(cleanTitle('Title: "Planning the launch."')).toBe('Planning the launch')
    expect(cleanTitle('**Budget review**\nextra line')).toBe('Budget review')
  })
  it('keeps the main part of a long title', () => {
    expect(cleanTitle('Water Vapor Found Around Nearby Star: New Telescope Observes Galaxies Billions')).toBe('Water Vapor Found Around Nearby Star')
    expect(cleanTitle('One two three four five six seven eight nine ten')).toBe('One two three four five six seven eight…')
    expect(cleanTitle('Q&A: questions')).toBe('Q&A: questions')
  })
})

describe('planSummary', () => {
  it("uses the browser's summarizer when it has the language", async () => {
    fakeSummarizer('downloadable')
    expect(await planSummary('en')).toEqual({ engine: 'browser', ready: false })
  })
  it('falls back to keyword titles without the API or WebGPU', async () => {
    fakeSummarizer('unavailable')
    expect(await planSummary('hi')).toEqual({ engine: 'keywords' })
  })
})

describe('summarize', () => {
  it('summarizes a short recording in one section, without chapters', async () => {
    const { asked, created } = fakeSummarizer()
    const segs = [seg(0, 'We built a private transcription app.'), seg(1, 'It runs in the browser.'), seg(2, 'Nothing is uploaded.')]
    const progress = vi.fn()
    const s = await summarize(segs, 9, 'en', { engine: 'browser', ready: true }, progress, new AbortController().signal)

    expect(s.engine).toBe('browser')
    expect(s.chapters).toEqual([])
    expect(s.tldr).toBe('TLDR(short)')
    expect(s.points).toEqual(['First point', 'Second point'])
    // The transcript text went to the section summary, in the transcript's language.
    expect(asked[0]).toEqual({ type: 'tldr', length: 'short', text: 'We built a private transcription app. It runs in the browser. Nothing is uploaded.' })
    expect(created.every((c) => c.outputLanguage === 'en')).toBe(true)
    expect(progress).toHaveBeenLastCalledWith({ label: 'Done', fraction: 1 })
  })

  it('returns no summary and no chapters for a short recording with keyword titles only', async () => {
    const s = await summarize([seg(0, 'hello')], 3, 'en', { engine: 'keywords' }, () => {}, new AbortController().signal)
    expect(s).toMatchObject({ tldr: '', points: [], chapters: [], engine: 'keywords' })
  })

  it('stops when cancelled', async () => {
    fakeSummarizer()
    const ac = new AbortController()
    ac.abort()
    await expect(summarize([seg(0, 'a'), seg(1, 'b')], 6, 'en', { engine: 'browser', ready: true }, () => {}, ac.signal)).rejects.toThrow()
  })
})

describe('summaryMarkdown', () => {
  it('writes the sections that have content', () => {
    const md = summaryMarkdown('Talk', { tldr: 'Short.', points: ['A', 'B'], chapters: [{ start: 0, title: 'Intro' }, { start: 90, title: 'Q&A' }], engine: 'local', createdAt: 0 }, (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`)
    expect(md).toBe('# Talk\n\n## Summary\n\nShort.\n\n## Key points\n\n- A\n- B\n\n## Chapters\n\n- 0:00 Intro\n- 1:30 Q&A\n')
  })
})

describe('possible action items', () => {
  it('joins split commitments, quotes requests and preserves their source times', () => {
    const actions = actionItems([seg(0, 'Great. I’ll send'), seg(1, 'the notes tomorrow.'), seg(2, 'Could you book a room?')], 'en')
    expect(actions).toEqual([{ start: 0, text: 'I’ll send the notes tomorrow.' }, { start: 6, text: 'Could you book a room?' }])
    const md = summaryMarkdown('Talk', { tldr: '', points: [], chapters: [], engine: 'keywords', createdAt: 0 }, String, actions)
    expect(md).toContain('- [ ] 6 Could you book a room?')
  })

  it('skips negations, other languages and speaker changes within a phrase', () => {
    expect(actionItems([seg(0, 'I will not go. Please don’t call.'), seg(1, 'We need to'), { ...seg(2, 'go.'), speaker: 'S2' }], 'en')).toEqual([])
    expect(actionItems([seg(0, 'Please call me.')], 'fr')).toEqual([])
  })
})
