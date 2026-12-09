import {
  ADTS,
  FLAC,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
  AudioSample,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  VideoSample,
  canEncodeAudio,
  canEncodeVideo,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
} from 'mediabunny'
import { type CaptionSettings } from './captionStyle'
import { drawCaption } from './captions'
import { buildCues, cueAt } from './cues'
import { cutAt, cutSegments, keptSlices, toEdited, type Cut } from './cuts'
import { loadFont } from './fonts'
import { drawFrame, frameGeometry } from './frame'
import type { Segment, Speaker } from './types'

export interface BurnResult {
  blob: Blob
  ms: number
  width: number
  height: number
}

/** True if this browser can encode H.264 with WebCodecs. */
export async function canBurn(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false
  return canEncodeVideo('avc', { width: 1080, height: 1920 }).catch(() => false)
}

export type RenderMode = 'captions' | 'video' | 'audio'

interface RenderOptions {
  segments: Segment[]
  settings: CaptionSettings
  speakers?: Speaker[]
  /** Parts of the recording to leave out (src/lib/cuts.ts). */
  cuts?: Cut[]
}

/** Fade at each join so the cut doesn't click, in seconds. */
const FADE = 0.004

/** AAC where the browser can encode it, else Opus (both fit MP4). */
async function audioCodec(): Promise<'aac' | 'opus'> {
  return (await canEncodeAudio('aac').catch(() => false)) ? 'aac' : 'opus'
}

/** Audio sample → the parts outside the cuts, moved to the edited timeline, with short fades at the joins. */
function cutAudio(sample: AudioSample, cuts: Cut[]): AudioSample[] | null {
  const out: AudioSample[] = []
  const rate = sample.sampleRate
  for (const k of keptSlices(cuts, sample.timestamp, sample.timestamp + sample.duration)) {
    const a = Math.max(0, Math.round((k.start - sample.timestamp) * rate))
    const b = Math.min(sample.numberOfFrames, Math.round((k.end - sample.timestamp) * rate))
    if (b <= a) continue
    let part = a === 0 && b === sample.numberOfFrames ? sample.clone() : sample.trim(a, b)
    if (k.afterCut || k.beforeCut) part = faded(part, k.afterCut, k.beforeCut)
    part.setTimestamp(k.to)
    out.push(part)
  }
  return out.length ? out : null
}

function faded(s: AudioSample, fadeIn: boolean, fadeOut: boolean): AudioSample {
  const n = s.numberOfFrames
  const channels = s.numberOfChannels
  const data = new Float32Array(n * channels)
  for (let c = 0; c < channels; c++) s.copyTo(data.subarray(c * n, (c + 1) * n), { planeIndex: c, format: 'f32-planar' })
  const len = Math.min(n, Math.max(1, Math.round(FADE * s.sampleRate)))
  for (let c = 0; c < channels; c++) {
    const ch = data.subarray(c * n, (c + 1) * n)
    for (let i = 0; i < len; i++) {
      const g = i / len
      if (fadeIn) ch[i] *= g
      if (fadeOut) ch[n - 1 - i] *= g
    }
  }
  const out = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels, sampleRate: s.sampleRate, timestamp: s.timestamp })
  s.close()
  return out
}

/**
 * Render the recording through WebCodecs:
 * - 'captions': an MP4 with captions drawn into every frame (hardware H.264
 *   where available), cropped or padded to the chosen shape, as previewed;
 * - 'video': the video as it is, without captions;
 * - 'audio': just the sound, as M4A.
 * Cut parts are left out: their frames are dropped, the audio is trimmed to the
 * sample with a short fade at each join, and captions follow the edited text.
 * Without cuts, the audio of a video is copied through untouched when the codec
 * fits MP4, so it stays in sync and loses no quality.
 */
export async function renderMedia(
  media: Blob,
  mode: RenderMode,
  { segments, settings, speakers, cuts = [] }: RenderOptions,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<BurnResult> {
  const t0 = performance.now()
  const { style, framing } = settings
  const input = new Input({ source: new BlobSource(media), formats: [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, OGG, ADTS, FLAC] })
  const track = mode === 'audio' ? null : await input.getPrimaryVideoTrack()
  if (mode !== 'audio' && !track) throw new Error('This file has no video track')
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const cutting = cuts.length > 0
  const edited = cutSegments(segments, cuts)

  let width = 0
  let height = 0
  let video: ConversionVideoOptions = { discard: true }
  if (track && mode === 'captions') {
    const cues = buildCues(edited, style.wordsPerCaption, { speakers, colors: style.speakerColors, names: style.speakerNames })
    await loadFont(style, edited.map((x) => x.text).join(''))
    const g = frameGeometry(track.displayWidth, track.displayHeight, framing)
    ;({ width, height } = g)
    const canvas = new OffscreenCanvas(g.width, g.height)
    const ctx = canvas.getContext('2d')!
    video = {
      codec: 'avc',
      bitrate: QUALITY_HIGH,
      forceTranscode: true,
      processedWidth: g.width,
      processedHeight: g.height,
      process: (sample) => {
        if (cutting && !retime(sample, cuts)) return null
        drawFrame(ctx, (c, ...r) => sample.draw(c, ...r), g)
        const t = sample.timestamp
        drawCaption(ctx, cueAt(cues, t), t, style, g.width, g.height)
        return canvas
      },
    }
  } else if (track) {
    ;({ displayWidth: width, displayHeight: height } = track)
    video = {
      codec: 'avc',
      bitrate: QUALITY_HIGH,
      ...(cutting ? { forceTranscode: true, process: (sample) => (retime(sample, cuts) ? sample : null) } : null),
    }
  }
  const audio: ConversionAudioOptions = cutting
    ? { codec: await audioCodec(), forceTranscode: true, process: (sample) => cutAudio(sample, cuts) }
    : mode === 'audio'
      ? { codec: await audioCodec() }
      : {}

  const conversion = await Conversion.init({ input, output, video, audio })
  if (!conversion.isValid) {
    const why = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ')
    throw new Error(`This ${mode === 'audio' ? 'recording' : 'video'} can't be re-encoded in this browser (${why})`)
  }
  conversion.onProgress = onProgress
  const abort = () => void conversion.cancel()
  signal?.addEventListener('abort', abort)
  try {
    await conversion.execute()
  } finally {
    signal?.removeEventListener('abort', abort)
  }

  return {
    blob: new Blob([target.buffer!], { type: mode === 'audio' ? 'audio/mp4' : 'video/mp4' }),
    ms: performance.now() - t0,
    width,
    height,
  }
}

/** Move a frame to the edited timeline; false when it falls inside a cut. */
function retime(sample: VideoSample, cuts: Cut[]): boolean {
  const t = sample.timestamp
  if (cutAt(cuts, t)) return false
  const start = toEdited(cuts, t)
  const end = toEdited(cuts, t + sample.duration)
  sample.setTimestamp(start)
  sample.setDuration(Math.max(end - start, 1e-6))
  return true
}

/** True if this browser can encode audio for an M4A file with WebCodecs. */
export async function canRenderAudio(): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false
  return (await canEncodeAudio('aac').catch(() => false)) || (await canEncodeAudio('opus').catch(() => false))
}
