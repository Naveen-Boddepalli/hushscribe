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
import { captionAt, drawCaption } from './captions'
import type { Segment } from './types'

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
 * H.264 where available). Audio is copied through untouched when the codec
 * fits MP4, so it stays in sync and loses no quality.
 */
export async function burnCaptions(
  media: Blob,
  segments: Segment[],
  onProgress: (fraction: number) => void,
): Promise<BurnResult> {
  const t0 = performance.now()
  const input = new Input({ source: new BlobSource(media), formats: [MP4, QTFF, WEBM, MATROSKA] })
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })

  let canvas: OffscreenCanvas | null = null
  let ctx: OffscreenCanvasRenderingContext2D | null = null
  const conversion = await Conversion.init({
    input,
    output,
    video: {
      codec: 'avc',
      bitrate: QUALITY_HIGH,
      forceTranscode: true,
      process: (sample) => {
        const w = sample.displayWidth
        const h = sample.displayHeight
        if (!canvas || canvas.width !== w || canvas.height !== h) {
          canvas = new OffscreenCanvas(w, h)
          ctx = canvas.getContext('2d')!
        }
        sample.draw(ctx!, 0, 0, w, h)
        drawCaption(ctx!, captionAt(segments, sample.timestamp), w, h)
        return canvas
      },
    },
  })
  if (!conversion.isValid) {
    const why = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ')
    throw new Error(`This video can't be re-encoded in this browser (${why})`)
  }
  conversion.onProgress = onProgress
  await conversion.execute()

  const video = await input.getPrimaryVideoTrack()
  return {
    blob: new Blob([target.buffer!], { type: 'video/mp4' }),
    ms: performance.now() - t0,
    width: video?.displayWidth ?? 0,
    height: video?.displayHeight ?? 0,
  }
}
