import type { CaptionSettings } from './captionStyle'
import type { Cut } from './cuts'
import type { Summary } from './summarize'

/** One word with times in seconds. `text` keeps Whisper's leading space, if any. */
export interface Word {
  text: string
  start: number
  end: number
  /**
   * How sure Whisper was of this word, 0–1 (src/lib/confidence.ts). Missing on
   * words typed by hand and on transcripts made before it was measured.
   */
  confidence?: number
}

/** One line of transcript with times in seconds. */
export interface Segment {
  id: string
  start: number
  end: number
  text: string
  /** Word timings, when the model produced them. Kept in step with `text`. */
  words?: Word[]
  /** Speaker id (see Project.speakers), once speakers have been found. */
  speaker?: string
}

/** A voice found by diarization; the user can rename it. */
export interface Speaker {
  id: string
  name: string
}

/** Readability rules for subtitle lines. */
export interface SubtitleRules {
  maxCharsPerLine: number
  maxLines: number
  /** Seconds. */
  minDuration: number
  maxDuration: number
  /** Characters per second above which a line is hard to read. */
  maxCps: number
}

export const DEFAULT_RULES: SubtitleRules = {
  maxCharsPerLine: 42,
  maxLines: 2,
  minDuration: 1,
  maxDuration: 7,
  maxCps: 20,
}

export type ModelTier = 'instant' | 'fast' | 'balanced' | 'best'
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
  /** Waveform peaks, 100 per second (see lib/peaks). Missing on old projects until reopened. */
  peaks?: Uint8Array
  /** Per-project subtitle rules; DEFAULT_RULES when unset. */
  rules?: SubtitleRules
  /** Burned-in caption look and output frame; defaults when unset. */
  captions?: CaptionSettings
  /** Speakers found in the recording, in order of first appearance. */
  speakers?: Speaker[]
  /** 'translate' makes an English version of non-English speech. */
  task?: 'transcribe' | 'translate'
  /**
   * Set on a transcript translated from another one (src/lib/translate.ts): the
   * language actually spoken. `language` is then the language of the text.
   */
  translatedFrom?: string
  /** Parts of the recording left out of playback and exports (src/lib/cuts.ts). */
  cuts?: Cut[]
  /** Summary, key points and chapters (src/lib/summarize.ts), once made. */
  summary?: Summary
  /** Names and jargon given to Whisper to steer spelling, one per line or comma separated. */
  vocabulary?: string
}
