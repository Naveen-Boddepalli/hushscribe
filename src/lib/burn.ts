import {
  MATROSKA,
  MP4,
  QTFF,
  WEBM,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeVideo,
} from 'mediabunny'
import { type CaptionSettings } from './captionStyle'
import { drawCaption } from './captions'
import { buildCues, cueAt } from './cues'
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

/**
 * Re-encode a video with captions drawn into every frame (WebCodecs, hardware
 * H.264 where available), cropped or padded to the chosen shape. Audio is
 * copied through untouched when the codec fits MP4, so it stays in sync and
 * loses no quality.
 */
export async function burnCaptions(
  media: Blob,
  segments: Segment[],
  settings: CaptionSettings,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  speakers?: Speaker[],
): Promise<BurnResult> {
  const t0 = performance.now()
  const { style, framing } = settings
  const cues = buildCues(segments, style.wordsPerCaption, { speakers, colors: style.speakerColors, names: style.speakerNames })
  await loadFont(style, segments.map((x) => x.text).join(''))
  const input = new Input({ source: new BlobSource(media), formats: [MP4, QTFF, WEBM, MATROSKA] })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('This file has no video track')
  const g = frameGeometry(track.displayWidth, track.displayHeight, framing)
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })

  const canvas = new OffscreenCanvas(g.width, g.height)
  const ctx = canvas.getContext('2d')!
  const conversion = await Conversion.init({
    input,
    output,
    video: {
      codec: 'avc',
      bitrate: QUALITY_HIGH,
      forceTranscode: true,
      processedWidth: g.width,
      processedHeight: g.height,
      process: (sample) => {
        drawFrame(ctx, (c, ...r) => sample.draw(c, ...r), g)
        const t = sample.timestamp
        drawCaption(ctx, cueAt(cues, t), t, style, g.width, g.height)
        return canvas
      },
    },
  })
  if (!conversion.isValid) {
    const why = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ')
    throw new Error(`This video can't be re-encoded in this browser (${why})`)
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
    blob: new Blob([target.buffer!], { type: 'video/mp4' }),
    ms: performance.now() - t0,
    width: g.width,
    height: g.height,
  }
}
