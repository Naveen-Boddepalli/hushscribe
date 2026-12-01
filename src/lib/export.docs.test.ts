import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { paragraphs, toDocx, toJson, toMarkdown } from './export'
import type { Segment, Speaker } from './types'
import { crc32 } from './zip'

const seg = (id: string, start: number, end: number, text: string, speaker?: string): Segment => ({ id, start, end, text, speaker })
const speakers: Speaker[] = [
  { id: 'S1', name: 'Ana' },
  { id: 'S2', name: 'Raj & Co' },
]
const lines = [
  seg('a', 0, 1, ' Hi.', 'S1'),
  seg('b', 1.2, 2, 'How are you?', 'S1'),
  seg('c', 2.1, 3, 'Good <thanks>.', 'S2'),
  seg('d', 6, 7, 'After a pause.', 'S2'),
  seg('e', 7, 8, '   '),
]

/** Reads a stored (or deflated) ZIP into name → text. */
function unzip(buf: Uint8Array): Record<string, string> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const out: Record<string, string> = {}
  let p = 0
  while (v.getUint32(p, true) === 0x04034b50) {
    const method = v.getUint16(p + 8, true)
    const crc = v.getUint32(p + 14, true)
    const size = v.getUint32(p + 18, true)
    const nameLen = v.getUint16(p + 26, true)
    const extra = v.getUint16(p + 28, true)
    const name = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nameLen))
    let data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size)
    if (method === 8) data = inflateRawSync(data)
    expect(crc32(data)).toBe(crc)
    out[name] = new TextDecoder().decode(data)
    p += 30 + nameLen + extra + size
  }
  return out
}

describe('document exports', () => {
  it('groups lines into paragraphs by speaker and pause', () => {
    expect(paragraphs(lines, speakers)).toEqual([
      { start: 0, speaker: 'Ana', text: 'Hi. How are you?' },
      { start: 2.1, speaker: 'Raj & Co', text: 'Good <thanks>.' },
      { start: 6, speaker: 'Raj & Co', text: 'After a pause.' },
    ])
    expect(paragraphs([seg('a', 0, 1, 'One'), seg('b', 1.5, 2, 'two')]).map((p) => p.text)).toEqual(['One two'])
  })

  it('writes Markdown with timestamps', () => {
    expect(toMarkdown(lines, speakers, 'Interview')).toBe(
      '# Interview\n\n**[0:00] Ana:** Hi. How are you?\n\n**[0:02] Raj & Co:** Good <thanks>.\n\n**[0:06] Raj & Co:** After a pause.\n',
    )
    expect(toMarkdown([seg('a', 65, 66, 'Solo')], undefined, 'T')).toContain('**[1:05]** Solo')
  })

  it('writes JSON with words and speaker names', () => {
    const withWords = [{ ...lines[0], words: [{ text: ' Hi.', start: 0.1234, end: 0.9 }] }]
    const doc = JSON.parse(toJson(withWords, speakers, { name: 'x.mp3', language: 'en', duration: 8 }))
    expect(doc).toEqual({
      name: 'x.mp3',
      language: 'en',
      duration: 8,
      speakers,
      segments: [{ start: 0, end: 1, text: 'Hi.', speaker: 'Ana', words: [{ text: 'Hi.', start: 0.123, end: 0.9 }] }],
    })
  })

  it('writes a valid DOCX package', () => {
    const files = unzip(toDocx(lines, speakers, 'Interview'))
    expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml'])
    const doc = files['word/document.xml']
    expect(doc).toContain('Interview')
    expect(doc).toContain('[0:02] Raj &amp; Co: ')
    expect(doc).toContain('Good &lt;thanks&gt;.')
    expect(doc.match(/<w:p>/g)).toHaveLength(4)
  })

  it('computes CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})
