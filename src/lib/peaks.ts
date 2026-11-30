/** Waveform resolution stored with each project. */
export const PEAKS_PER_SECOND = 100

/**
 * Peak level per 10 ms of audio, scaled to 0–255. One hour is ~360 KB, small
 * enough to keep in IndexedDB so the waveform shows without decoding again.
 */
export function computePeaks(audio: Float32Array, sampleRate: number, perSecond = PEAKS_PER_SECOND): Uint8Array {
  const bin = Math.max(1, Math.round(sampleRate / perSecond))
  const out = new Uint8Array(Math.ceil(audio.length / bin))
  for (let i = 0; i < out.length; i++) {
    let max = 0
    const end = Math.min(audio.length, (i + 1) * bin)
    for (let j = i * bin; j < end; j++) {
      const v = audio[j] < 0 ? -audio[j] : audio[j]
      if (v > max) max = v
    }
    out[i] = Math.min(255, Math.round(max * 255))
  }
  return out
}

/** Highest peak (0–1) between two times, for drawing one pixel column. */
export function peakBetween(peaks: Uint8Array, from: number, to: number, perSecond = PEAKS_PER_SECOND): number {
  const a = Math.max(0, Math.floor(from * perSecond))
  const b = Math.min(peaks.length, Math.max(a + 1, Math.ceil(to * perSecond)))
  let max = 0
  for (let i = a; i < b; i++) if (peaks[i] > max) max = peaks[i]
  return max / 255
}
