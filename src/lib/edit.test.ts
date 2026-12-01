import { describe, expect, it } from 'vitest'
import { History, mergeWithNext, moveBy, remove, setText, setTimes, snapPoints, snapTo, splitAt } from './edit'
import type { Segment, Word } from './types'

const w = (text: string, start: number, end: number): Word => ({ text, start, end })
const withWords: Segment = {
  id: 'a',
  start: 0,
  end: 2,
  text: 'hello big world',
  words: [w(' hello', 0, 0.5), w(' big', 0.6, 1), w(' world', 1.2, 2)],
}
const plain: Segment = { id: 'b', start: 3, end: 5, text: 'second line here' }
const third: Segment = { id: 'c', start: 6, end: 7, text: 'third' }
const segs = [withWords, plain, third]

describe('setText', () => {
  it('updates text and word timings', () => {
    const out = setText(segs, 'a', 'hello small world')
    expect(out[0].text).toBe('hello small world')
    expect(out[0].words!.map((x) => x.text.trim())).toEqual(['hello', 'small', 'world'])
    expect(out[0].words![2].start).toBe(1.2)
    expect(segs[0].text).toBe('hello big world') // immutable
  })
  it('deletes a line when the text is cleared', () => {
    expect(setText(segs, 'b', '   ').map((s) => s.id)).toEqual(['a', 'c'])
  })
  it('returns the same array when nothing changed', () => {
    expect(setText(segs, 'b', ' second  line here ')).toBe(segs)
  })
})

describe('splitAt', () => {
  it('snaps to a word boundary and uses word times', () => {
    const r = splitAt(segs, 'a', 8)! // caret after "hello bi"
    expect(r.segments.map((s) => s.text)).toEqual(['hello big', 'world', 'second line here', 'third'])
    expect(r.segments[0].end).toBe(1)
    expect(r.segments[1].start).toBe(1.2)
    expect(r.segments[1].id).toBe(r.newId)
  })
  it('divides time by text length without word timings', () => {
    const r = splitAt(segs, 'b', 7)!
    expect(r.segments[1].text).toBe('second')
    expect(r.segments[2].text).toBe('line here')
    expect(r.segments[1].end).toBeCloseTo(3 + 2 * (7 / 16))
  })
  it('refuses to split at the edges', () => {
    expect(splitAt(segs, 'b', 0)).toBeNull()
    expect(splitAt(segs, 'c', 5)).toBeNull()
  })
})

describe('mergeWithNext', () => {
  it('joins text and spans both lines', () => {
    const out = mergeWithNext(segs, 'a')
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ id: 'a', start: 0, end: 5, text: 'hello big world second line here' })
    expect(out[0].words).toBeUndefined()
  })
  it('keeps words when both lines have them', () => {
    const r = splitAt(segs, 'a', 9)!
    const out = mergeWithNext(r.segments, 'a')
    expect(out[0].text).toBe('hello big world')
    expect(out[0].words).toHaveLength(3)
  })
  it('does nothing on the last line', () => {
    expect(mergeWithNext(segs, 'c')).toBe(segs)
  })
})

describe('times', () => {
  it('clamps to neighbours and keeps a minimum length', () => {
    const out = setTimes(segs, 'b', 1, 6.5)
    expect(out[1].start).toBe(2)
    expect(out[1].end).toBe(6)
    const tiny = setTimes(segs, 'b', 4, 4)
    expect(tiny[1].end - tiny[1].start).toBeCloseTo(0.1)
  })
  it('clamps word times into the new range', () => {
    const out = setTimes(segs, 'a', 0.7, 1.5)
    expect(out[0].words!.map((x) => [x.start, x.end])).toEqual([
      [0.7, 0.7],
      [0.7, 1],
      [1.2, 1.5],
    ])
  })
  it('moves a line without overlapping', () => {
    const out = moveBy(segs, 'b', 5)
    expect(out[1].start).toBe(4)
    expect(out[1].end).toBe(6)
    expect(remove(segs, 'b').map((s) => s.id)).toEqual(['a', 'c'])
  })
})

describe('History', () => {
  it('undoes and redoes', () => {
    const h = new History()
    const s1 = setText(segs, 'c', 'changed')
    h.push(segs)
    h.push(segs) // duplicate push is ignored
    expect(h.undo(s1)).toBe(segs)
    expect(h.undo(segs)).toBeNull()
    expect(h.redo(segs)).toBe(s1)
    expect(h.canRedo).toBe(false)
  })
})

describe('snapping', () => {
  const segs: Segment[] = [
    { id: 'a', start: 0, end: 1, text: 'One' },
    {
      id: 'b',
      start: 1.5,
      end: 3,
      text: 'Two three',
      words: [
        { text: ' Two', start: 1.6, end: 2 },
        { text: ' three', start: 2.2, end: 2.9 },
      ],
    },
    { id: 'c', start: 3.4, end: 4, text: 'Four' },
  ]

  it('offers word boundaries and neighbouring edges', () => {
    expect(snapPoints(segs, 'b')).toEqual([1.6, 2, 2.2, 2.9, 1, 3.4])
    expect(snapPoints(segs, 'a')).toEqual([1.5])
    expect(snapPoints(segs, 'zz')).toEqual([])
  })

  it('snaps to the nearest point within tolerance', () => {
    expect(snapTo(1.65, [1.6, 2], 0.1)).toBe(1.6)
    expect(snapTo(2.15, [2, 2.2], 0.1)).toBe(2.2)
    expect(snapTo(1.8, [1.6, 2], 0.1)).toBe(1.8)
  })
})
