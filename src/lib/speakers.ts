import { assignSpeakers, speakerId } from './diarize'
import type { Segment, Speaker } from './types'

/** Distinct colours that read on light and dark backgrounds. */
export const SPEAKER_COLORS = ['#3a7bd5', '#e0703a', '#2e9e6a', '#b84fc4', '#c9a227', '#d6455d', '#3aa7b8', '#7a6ad8']

/** Colour by speaker number (S1, S2, …), so it never changes when others are merged away. */
export function speakerColor(_speakers: Speaker[] | undefined, id: string | undefined): string | undefined {
  const n = id ? Number(id.replace(/^S/, '')) : NaN
  return Number.isFinite(n) && n > 0 ? SPEAKER_COLORS[(n - 1) % SPEAKER_COLORS.length] : undefined
}

/** Speakers that still have lines (merged-away ones stay listed so undo can bring them back). */
export function activeSpeakers(speakers: Speaker[] | undefined, segments: Segment[]): Speaker[] {
  if (!speakers?.length) return []
  const used = new Set(segments.map((s) => s.speaker))
  return speakers.filter((s) => used.has(s.id))
}

export const speakerName = (speakers: Speaker[] | undefined, id: string | undefined) =>
  (id && speakers?.find((s) => s.id === id)?.name) || ''

/**
 * Give lines the speakers found by diarization, numbering them in the order
 * they first speak (so "Speaker 1" is whoever talks first).
 */
export function applyDiarization(segments: Segment[], activity: Float32Array[]): { segments: Segment[]; speakers: Speaker[] } {
  const raw = assignSpeakers(segments, activity)
  const order = new Map<string, string>()
  for (const s of raw) if (s.speaker && !order.has(s.speaker)) order.set(s.speaker, speakerId(order.size))
  const out = raw.map((s) => (s.speaker ? { ...s, speaker: order.get(s.speaker) } : s))
  const speakers = [...order.values()].map((id, i) => ({ id, name: `Speaker ${i + 1}` }))
  return { segments: out, speakers }
}

/** A fresh id for a speaker the user adds by hand. */
export function nextSpeakerId(speakers: Speaker[]): string {
  const used = new Set(speakers.map((s) => s.id))
  for (let i = 1; ; i++) if (!used.has(speakerId(i - 1))) return speakerId(i - 1)
}

export function setSpeaker(segments: Segment[], id: string, speaker: string): Segment[] {
  return segments.map((s) => (s.id === id ? { ...s, speaker } : s))
}

/** Move every line of one speaker to another. */
export function mergeSpeaker(segments: Segment[], from: string, into: string): Segment[] {
  return segments.map((s) => (s.speaker === from ? { ...s, speaker: into } : s))
}

/** True where a new speaker turn starts. */
export const turnStart = (s: Segment, prev?: Segment) => !!s.speaker && s.speaker !== prev?.speaker
