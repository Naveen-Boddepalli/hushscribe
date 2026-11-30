export const SAMPLE_RATE = 16000

/**
 * Decode any audio or video file the browser can read and return 16 kHz mono
 * Float32 samples, which is what Whisper expects.
 *
 * Uses the Web Audio decoder (handles mp3, m4a, wav, webm, and the audio track
 * of most mp4/mov files). An ffmpeg.wasm fallback for odd codecs comes later.
 */
export async function decodeToMono16k(file: Blob): Promise<Float32Array> {
  const bytes = await file.arrayBuffer()
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
  let decoded: AudioBuffer
  try {
    decoded = await ctx.decodeAudioData(bytes)
  } catch {
    throw new Error(
      "This browser couldn't decode the file's audio. Try mp3, m4a, wav, or an mp4 with AAC audio.",
    )
  } finally {
    void ctx.close()
  }

  if (decoded.sampleRate === SAMPLE_RATE && decoded.numberOfChannels === 1) {
    return decoded.getChannelData(0)
  }

  // Resample and downmix in one pass with an offline context.
  const length = Math.ceil(decoded.duration * SAMPLE_RATE)
  const offline = new OfflineAudioContext(1, length, SAMPLE_RATE)
  const src = offline.createBufferSource()
  src.buffer = decoded
  src.connect(offline.destination)
  src.start()
  const rendered = await offline.startRendering()
  return rendered.getChannelData(0)
}
