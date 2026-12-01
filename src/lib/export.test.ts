import { describe, expect, it } from 'vitest'
import { formatClock, formatTimestamp, toSrt, toTxt, toVtt } from './export'
import type { Segment } from './types'

const segs: Segment[] = [
  { id: 'a', start: 0, end: 2.5, text: ' Hello there. ' },
  { id: 'b', start: 2.5, end: 3, text: '   ' },
  { id: 'c', start: 3723.5, end: 3725.0004, text: 'Second line' },
]

describe('formatTimestamp', () => {
  it('formats hours, minutes, seconds and ms', () => {
    expect(formatTimestamp(3723.5, ',')).toBe('01:02:03,500')
    expect(formatTimestamp(0, '.')).toBe('00:00:00.000')
  })
  it('rounds to the nearest millisecond and carries over', () => {
    expect(formatTimestamp(59.9996, ',')).toBe('00:01:00,000')
  })
  it('clamps negatives to zero', () => {
    expect(formatTimestamp(-1, ',')).toBe('00:00:00,000')
  })
})

describe('formatClock', () => {
  it('omits hours when under an hour', () => {
    expect(formatClock(75)).toBe('1:15')
    expect(formatClock(3723)).toBe('1:02:03')
  })

  it('shows unknown lengths as 0:00', () => {
    expect(formatClock(Infinity)).toBe('0:00')
    expect(formatClock(NaN)).toBe('0:00')
  })
})

describe('exports', () => {
  it('TXT drops empty lines and trims', () => {
    expect(toTxt(segs)).toBe('Hello there.\nSecond line\n')
  })
  it('SRT numbers cues from 1 and skips empty ones', () => {
    expect(toSrt(segs)).toBe(
      '1\n00:00:00,000 --> 00:00:02,500\nHello there.\n\n' +
        '2\n01:02:03,500 --> 01:02:05,000\nSecond line\n',
    )
  })
  it('VTT has a header and dot separators', () => {
    expect(toVtt(segs)).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nHello there.\n\n' +
        '01:02:03.500 --> 01:02:05.000\nSecond line\n',
    )
  })
})

describe('line wrapping with rules', () => {
  it('breaks long cues into balanced lines in SRT and VTT', () => {
    const segs = [{ id: 'a', start: 0, end: 4, text: 'You uploaded a recording to a server, waited, and hoped the company' }]
    const rules = { maxCharsPerLine: 42, maxLines: 2, minDuration: 1, maxDuration: 7, maxCps: 20 }
    expect(toSrt(segs, rules)).toContain('a server,\nwaited')
    expect(toVtt(segs, rules)).toContain('a server,\nwaited')
    expect(toTxt(segs)).toContain('a server, waited')
  })
})

describe('exports with speakers', () => {
  const speakers = [
    { id: 'S1', name: 'Ana' },
    { id: 'S2', name: 'Raj <host>' },
  ]
  const lines: Segment[] = [
    { id: '1', start: 0, end: 1, text: 'Hi.', speaker: 'S1' },
    { id: '2', start: 1, end: 2, text: 'How are you?', speaker: 'S1' },
    { id: '3', start: 2, end: 3, text: 'Good.', speaker: 'S2' },
  ]
  it('writes one paragraph per turn in TXT', () => {
    expect(toTxt(lines, undefined, speakers)).toBe('Ana (0:00)\nHi. How are you?\n\nRaj <host> (0:02)\nGood.\n')
  })
  it('names the speaker at each turn in SRT', () => {
    const srt = toSrt(lines, undefined, speakers)
    expect(srt).toContain('Ana: Hi.')
    expect(srt).toContain('\nHow are you?\n')
    expect(srt).toContain('Raj <host>: Good.')
  })
  it('uses voice spans in VTT', () => {
    const vtt = toVtt(lines, undefined, speakers)
    expect(vtt).toContain('<v Ana>Hi.')
    expect(vtt).toContain('<v Raj &lt;host&gt;>Good.')
  })
  it('is unchanged without speakers', () => {
    expect(toTxt(lines)).toBe('Hi.\nHow are you?\nGood.\n')
  })
})
