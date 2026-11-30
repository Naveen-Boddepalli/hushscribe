/** One line of transcript with times in seconds. */
export interface Segment {
  id: string
  start: number
  end: number
  text: string
}

export type ModelTier = 'fast' | 'balanced' | 'best'
export type Device = 'webgpu' | 'wasm'

export interface Project {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  mediaType: string
  /** Original file, kept so the player works after a reload. */
  media: Blob
  duration: number
  /** Language the user picked, or 'auto'. */
  language: string
  /** Set when language was 'auto' and detection ran. */
  detectedLanguage?: string
  tier: ModelTier
  segments: Segment[]
  /** Seconds of audio transcribed so far; lets an interrupted job resume. */
  processedSeconds: number
  /** True once transcription ran to the end. */
  complete: boolean
}
