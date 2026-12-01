import { describe, expect, it } from 'vitest'
import { FRAME_SEC, aggregate, assignSpeakers, cluster, decodeWindow, localSpeakers, normalize, speakerError, windowStarts, WINDOW, STEP } from './diarize'
import type { Segment } from './types'

const unit = (...v: number[]) => normalize(new Float32Array(v))

describe('windows and decoding', () => {
  it('covers the whole file with overlapping windows', () => {
    expect(windowStarts(WINDOW - 1)).toEqual([0])
    expect(windowStarts(WINDOW + STEP + 1)).toEqual([0, STEP, 2 * STEP])
  })

  it('decodes powerset logits into per-speaker activity', () => {
    // frame 0: nobody, 1: spk 1, 2: spk 2 + 3 overlap
    const logits = [9, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]
    const act = decodeWindow(logits, 3)
    expect([...act[0]]).toEqual([0, 1, 0])
    expect([...act[1]]).toEqual([0, 0, 1])
    expect([...act[2]]).toEqual([0, 0, 1])
  })

  it('embeds speakers with enough speech, preferring solo frames', () => {
    const n = 100
    const a = new Uint8Array(n).fill(1)
    const b = new Uint8Array(n)
    b.fill(1, 0, 10) // overlaps a for 10 frames only
    const c = new Uint8Array(n)
    const ls = localSpeakers(0, [a, b, c], 0.5)
    expect(ls).toHaveLength(1)
    expect(ls[0].frames).toEqual([[10, 100]])
    expect(ls[0].seconds).toBeCloseTo(90 * FRAME_SEC)
  })
})

describe('cluster', () => {
  const emb = [unit(1, 0.1, 0), unit(0.9, 0, 0.1), unit(0, 1, 0.1), unit(0.1, 0.95, 0), unit(1, 0, 0.05)]
  it('groups similar voices', () => {
    expect(cluster(emb, [0, 1, 2, 3, 4], { threshold: 0.3 })).toEqual([0, 0, 1, 1, 0])
  })
  it('never merges two voices from the same window', () => {
    const labels = cluster([unit(1, 0), unit(1, 0.01)], [0, 0], { threshold: 0.5 })
    expect(labels[0]).not.toBe(labels[1])
  })
  it('stops at the requested number of speakers', () => {
    expect(new Set(cluster(emb, [0, 1, 2, 3, 4], { speakers: 1, threshold: 0 })).size).toBe(1)
  })
  it('folds tiny clusters into big ones', () => {
    const labels = cluster([...emb, unit(0, 0, 1)], [0, 1, 2, 3, 4, 5], { threshold: 0.3, weights: [5, 5, 5, 5, 5, 0.2] })
    expect(new Set(labels).size).toBe(2)
  })
})

describe('assignSpeakers', () => {
  it('splits a line where the speaker changes', () => {
    const frames = Math.ceil(3 / FRAME_SEC)
    const a = new Uint8Array(frames)
    const b = new Uint8Array(frames)
    a.fill(1, 0, Math.round(1.5 / FRAME_SEC))
    b.fill(1, Math.round(1.5 / FRAME_SEC))
    const act = aggregate(3 * 16000, [0], [[a, b, new Uint8Array(frames)]], [
      { window: 0, local: 0, frames: [], seconds: 1 },
      { window: 0, local: 1, frames: [], seconds: 1 },
    ], [0, 1], 2)
    const seg: Segment = {
      id: 'x',
      start: 0,
      end: 3,
      text: 'how are you fine thanks',
      words: [
        { text: ' how', start: 0.1, end: 0.4 },
        { text: ' are', start: 0.5, end: 0.8 },
        { text: ' you', start: 0.9, end: 1.3 },
        { text: ' fine', start: 1.7, end: 2.1 },
        { text: ' thanks', start: 2.2, end: 2.8 },
      ],
    }
    const out = assignSpeakers([seg], act)
    expect(out.map((s) => [s.speaker, s.text])).toEqual([
      ['S1', 'how are you'],
      ['S2', 'fine thanks'],
    ])
    expect(out[0].id).toBe('x')
    expect(out[1].end).toBe(3)
  })
})

describe('speakerError', () => {
  const ref = [
    { speaker: 'A', start: 0, end: 2 },
    { speaker: 'B', start: 2, end: 4 },
  ]
  it('is zero for a perfect match under any labels', () => {
    expect(speakerError(ref, [{ speaker: 'S2', start: 0, end: 2 }, { speaker: 'S1', start: 2, end: 4 }])).toBe(0)
  })
  it('counts the wrongly labelled share', () => {
    expect(speakerError(ref, [{ speaker: 'S1', start: 0, end: 3 }, { speaker: 'S2', start: 3, end: 4 }])).toBeCloseTo(0.25, 1)
  })
})

describe('applyDiarization', () => {
  it('numbers speakers by who talks first', async () => {
    const { applyDiarization } = await import('./speakers')
    const frames = Math.ceil(2 / FRAME_SEC)
    const a = new Float32Array(frames)
    const b = new Float32Array(frames)
    b.fill(1, 0, Math.round(1 / FRAME_SEC))
    a.fill(1, Math.round(1 / FRAME_SEC))
    const r = applyDiarization(
      [
        { id: '1', start: 0.1, end: 0.8, text: 'first' },
        { id: '2', start: 1.2, end: 1.8, text: 'second' },
      ],
      [a, b],
    )
    expect(r.segments.map((s) => s.speaker)).toEqual(['S1', 'S2'])
    expect(r.speakers).toEqual([
      { id: 'S1', name: 'Speaker 1' },
      { id: 'S2', name: 'Speaker 2' },
    ])
  })
})
