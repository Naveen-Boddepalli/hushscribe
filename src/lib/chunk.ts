/**
 * Split audio into chunks Whisper can handle (≤30 s), cutting at the quietest
 * moment near the end of each window so words aren't chopped in half.
 *
 * This is an energy-based stand-in for Silero VAD; it also marks chunks that
 * are pure silence so we can skip them (Whisper tends to hallucinate there).
 */
export interface Chunk {
  /** Sample offsets, end exclusive. */
  start: number
  end: number
  silent: boolean
}

export interface ChunkOptions {
  sampleRate: number
  maxSeconds?: number
  minSeconds?: number
  frameSeconds?: number
  /** RMS below this counts as silence. */
  silenceRms?: number
}

export function frameRms(audio: Float32Array, start: number, end: number): number {
  let sum = 0
  for (let i = start; i < end; i++) sum += audio[i] * audio[i]
  return Math.sqrt(sum / Math.max(1, end - start))
}

export function chunkAudio(audio: Float32Array, opts: ChunkOptions): Chunk[] {
  const {
    sampleRate,
    maxSeconds = 28,
    minSeconds = 12,
    frameSeconds = 0.02,
    silenceRms = 0.005,
  } = opts
  const frame = Math.max(1, Math.round(frameSeconds * sampleRate))
  const maxLen = Math.round(maxSeconds * sampleRate)
  const minLen = Math.round(minSeconds * sampleRate)

  const chunks: Chunk[] = []
  let pos = 0
  while (pos < audio.length) {
    let end: number
    if (audio.length - pos <= maxLen) {
      end = audio.length
    } else {
      // Find the quietest frame between minLen and maxLen from pos.
      let best = pos + maxLen
      let bestRms = Infinity
      for (let f = pos + minLen; f + frame <= pos + maxLen; f += frame) {
        const rms = frameRms(audio, f, f + frame)
        if (rms < bestRms) {
          bestRms = rms
          best = f + Math.floor(frame / 2)
        }
      }
      end = best
    }
    chunks.push({ start: pos, end, silent: isSilent(audio, pos, end, frame, silenceRms) })
    pos = end
  }
  return chunks
}

/** A chunk is silent if no frame rises above the threshold. */
function isSilent(audio: Float32Array, start: number, end: number, frame: number, thr: number) {
  for (let f = start; f < end; f += frame) {
    if (frameRms(audio, f, Math.min(end, f + frame)) >= thr) return false
  }
  return true
}
