export const SAMPLE_RATE = 16000

/** Seconds resampled per step, and the overlap on each side that hides seams between steps. */
const BLOCK_S = 30
const PAD_S = 0.25

/**
 * Decode any audio or video file the browser can read and return 16 kHz mono
 * Float32 samples, which is what Whisper expects.
 *
 * Streams the file first (Mediabunny + WebCodecs): it reads the file in pieces
 * and keeps only the 16 kHz result, so a 2-hour video needs ~460 MB instead of
 * the whole file plus its full-rate decoded audio. It also opens containers the
 * Web Audio decoder can't (MKV, for example). Falls back to Web Audio.
 */
export async function decodeToMono16k(file: Blob): Promise<Float32Array> {
  try {
    const audio = await streamDecode(file)
    if (audio) return audio
  } catch (err) {
    console.warn('Streaming decode failed, using Web Audio instead', err)
  }
  return webAudioDecode(file)
}

/** Web Audio: decodes the whole file in one go. Handles what the browser itself plays. */
export async function webAudioDecode(file: Blob): Promise<Float32Array> {
  const bytes = await file.arrayBuffer()
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
  let decoded: AudioBuffer
  try {
    decoded = await ctx.decodeAudioData(bytes)
  } catch {
    throw new Error("This browser couldn't decode the file's audio. Try mp3, m4a, wav, or an mp4 with AAC audio.")
  } finally {
    void ctx.close()
  }
  if (decoded.sampleRate === SAMPLE_RATE && decoded.numberOfChannels === 1) return decoded.getChannelData(0)
  return resample(downmix(decoded), decoded.sampleRate)
}

function downmix(buf: AudioBuffer): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0)
  const out = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c)
    for (let i = 0; i < out.length; i++) out[i] += ch[i]
  }
  for (let i = 0; i < out.length; i++) out[i] /= buf.numberOfChannels
  return out
}

/** Native resampling (OfflineAudioContext) of mono samples to 16 kHz. */
async function resample(mono: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === SAMPLE_RATE) return mono
  const length = Math.ceil((mono.length / rate) * SAMPLE_RATE)
  const ctx = new OfflineAudioContext(1, Math.max(1, length), SAMPLE_RATE)
  const buf = ctx.createBuffer(1, mono.length, rate)
  buf.copyToChannel(mono as Float32Array<ArrayBuffer>, 0)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(ctx.destination)
  src.start()
  return (await ctx.startRendering()).getChannelData(0)
}

/** Growable 16 kHz output. */
class Output {
  data: Float32Array
  length = 0
  constructor(estimate: number) {
    this.data = new Float32Array(Math.max(SAMPLE_RATE, estimate))
  }
  write(at: number, samples: Float32Array) {
    const end = at + samples.length
    if (end > this.data.length) {
      const grown = new Float32Array(Math.max(end, Math.ceil(this.data.length * 1.25)))
      grown.set(this.data.subarray(0, this.length))
      this.data = grown
    }
    this.data.set(samples, at)
    this.length = Math.max(this.length, end)
  }
  result() {
    return this.length === this.data.length ? this.data : this.data.slice(0, this.length)
  }
}

/**
 * Streams the primary audio track, mixes it to mono at the source rate and
 * resamples 30 s at a time, with 0.25 s of overlap on each side so the
 * resampler's edges never land in the output. Returns null if Mediabunny can't
 * read the file or the browser can't decode its audio codec.
 */
export async function streamDecode(file: Blob): Promise<Float32Array | null> {
  // Loaded on demand so the app's first load stays small (the MP4 export shares it).
  const { ALL_FORMATS, AudioSampleSink, BlobSource, Input } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track || !(await track.canDecode())) return null
    const duration = await input.computeDuration().catch(() => 0)
    const out = new Output(Math.ceil(duration * SAMPLE_RATE))

    let rate = 0
    let pad = 0
    let block = 0
    // Source-rate mono samples; pending[0] is source frame `base`.
    let pending = new Float32Array(0)
    let pendingLength = 0
    let base = 0
    // Source frame where the next output block starts (block k starts at k × BLOCK_S seconds).
    let blockStart = 0
    let first = true

    const append = (samples: Float32Array, at: number) => {
      const end = at - base + samples.length
      if (end > pending.length) {
        const grown = new Float32Array(Math.max(end, pending.length * 2, block + 4 * pad))
        grown.set(pending.subarray(0, pendingLength))
        pending = grown
      }
      // A gap in timestamps is silence (the buffer may hold stale samples there).
      if (at - base > pendingLength) pending.fill(0, pendingLength, at - base)
      pending.set(samples, at - base)
      pendingLength = Math.max(pendingLength, end)
    }

    /** Resample [blockStart, blockStart + frames) using `pad` frames of context on each side. */
    const flush = async (frames: number) => {
      const from = Math.max(base, blockStart - pad)
      const to = Math.min(base + pendingLength, blockStart + frames + pad)
      const lead = blockStart - from
      const rendered = await resample(pending.slice(from - base, to - base), rate)
      const outAt = Math.round((blockStart / rate) * SAMPLE_RATE)
      const skip = Math.round((lead / rate) * SAMPLE_RATE)
      const keep = Math.round((frames / rate) * SAMPLE_RATE)
      out.write(outAt, rendered.subarray(skip, skip + keep))
      blockStart += frames
      // Drop what no later block needs (keep the next block's leading pad).
      const drop = Math.max(0, blockStart - pad - base)
      if (drop > 0) {
        pending.copyWithin(0, drop, pendingLength)
        pendingLength -= drop
        base += drop
      }
    }

    const sink = new AudioSampleSink(track)
    for await (const sample of sink.samples()) {
      try {
        if (first) {
          rate = sample.sampleRate
          pad = Math.round(PAD_S * rate)
          block = BLOCK_S * rate
          first = false
        }
        const frames = sample.numberOfFrames
        const channels = sample.numberOfChannels
        const mono = new Float32Array(frames)
        const plane = new Float32Array(frames)
        for (let c = 0; c < channels; c++) {
          sample.copyTo(plane, { planeIndex: c, format: 'f32-planar' })
          for (let i = 0; i < frames; i++) mono[i] += plane[i]
        }
        if (channels > 1) for (let i = 0; i < frames; i++) mono[i] /= channels
        // Place by timestamp so gaps stay silent and audio stays in sync with the video.
        const at = Math.max(base, Math.round(Math.max(0, sample.timestamp) * rate))
        append(mono, at)
      } finally {
        sample.close()
      }
      while (base + pendingLength >= blockStart + block + pad) await flush(block)
    }
    if (first) return null
    const rest = base + pendingLength - blockStart
    if (rest > 0) await flush(rest)
    return out.result()
  } finally {
    input.dispose()
  }
}
