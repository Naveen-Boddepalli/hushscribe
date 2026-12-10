import type { Segment } from './types'

let counter = 0
export const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`

export interface RawChunk {
  timestamp: [number, number | null]
  text: string
  /** Mean probability of the word's tokens, when measured. */
  confidence?: number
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
