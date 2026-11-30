import type { Segment } from './types'

let counter = 0
export const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`

export interface RawChunk {
  timestamp: [number, number | null]
  text: string
}

/**
 * Turn Whisper's per-chunk output into segments on the file's timeline.
 * `offset` and `chunkEnd` are in seconds.
 */
export function toSegments(raw: RawChunk[], offset: number, chunkEnd: number): Segment[] {
  const out: Segment[] = []
  for (const r of raw) {
    const text = r.text.trim()
    if (!text) continue
    const start = Math.min(chunkEnd, offset + (r.timestamp[0] ?? 0))
    const end = Math.min(chunkEnd, offset + (r.timestamp[1] ?? chunkEnd - offset))
    out.push({ id: newId(), start, end: Math.max(start, end), text })
  }
  return out
}

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Drop Whisper's classic hallucination: the same line repeated back to back.
 * `previous` is the last segment already accepted, so this works across chunks.
 */
export function dropRepeats(segments: Segment[], previous?: Segment): Segment[] {
  const out: Segment[] = []
  let last = previous ? norm(previous.text) : null
  for (const s of segments) {
    const n = norm(s.text)
    if (n && n === last) continue
    out.push(s)
    last = n
  }
  return out
}
