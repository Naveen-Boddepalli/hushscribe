import { SAMPLE_RATE } from './audio'
import { Resampler } from './live'

export type LiveSource = 'mic' | 'tab'

/** True if this browser can share a tab's sound (Chrome and Edge on a computer). */
export const canShareTab = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent)
export const canUseMic = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** Ask for the microphone, or for a tab with its sound. Throws a message people can act on. */
export async function openSource(kind: LiveSource): Promise<MediaStream> {
  try {
    if (kind === 'mic') return await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
      // Chrome: offer tabs first, and not this one.
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include',
    } as DisplayMediaStreamOptions)
    if (!stream.getAudioTracks().length) {
      for (const t of stream.getTracks()) t.stop()
      throw new Error('No sound was shared. Pick a tab and turn on "Also share tab audio".')
    }
    return stream
  } catch (err) {
    const name = err instanceof DOMException ? err.name : ''
    if (name === 'NotAllowedError') throw new Error(kind === 'mic' ? 'Microphone access was blocked. Allow it from the icon in the address bar, then try again.' : 'Sharing was cancelled.')
    if (name === 'NotFoundError') throw new Error('No microphone was found.')
    if (name === 'NotReadableError') throw new Error('The microphone is in use by another app.')
    throw err
  }
}

// Runs on the audio thread: averages the channels and hands each block to the page.
const TAP = `class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0]
    if (ch && ch.length && ch[0].length) {
      const n = ch[0].length
      const mono = new Float32Array(n)
      for (const c of ch) for (let i = 0; i < n; i++) mono[i] += c[i] / ch.length
      this.port.postMessage(mono, [mono.buffer])
    }
    return true
  }
}
registerProcessor('hushscribe-tap', Tap)`

/** The first container MediaRecorder here can write for these tracks. */
function recorderType(video: boolean): string {
  const options = video ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
}

/**
 * Captures a live stream two ways at once: a recording at full quality (kept
 * as the project's media) and 16 kHz mono samples for Whisper. Samples already
 * transcribed can be dropped, so long sessions don't fill memory.
 */
export class LiveCapture {
  readonly stream: MediaStream
  readonly mediaType: string
  /** Recent loudness, 0–1, for a level meter. */
  level = 0
  private ctx: AudioContext
  private recorder: MediaRecorder
  private recorded: Blob[] = []
  private chunks: { start: number; data: Float32Array }[] = []
  private total = 0
  private stopped: Promise<Blob> | null = null

  private constructor(stream: MediaStream, ctx: AudioContext, recorder: MediaRecorder, mediaType: string) {
    this.stream = stream
    this.ctx = ctx
    this.recorder = recorder
    this.mediaType = mediaType
  }

  static async start(stream: MediaStream): Promise<LiveCapture> {
    const ctx = new AudioContext()
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    const video = stream.getVideoTracks().length > 0
    const type = recorderType(video)
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : null), audioBitsPerSecond: 96_000, ...(video ? { videoBitsPerSecond: 1_500_000 } : null) })
    const mediaType = (recorder.mimeType || type || (video ? 'video/webm' : 'audio/webm')).split(';')[0]
    const cap = new LiveCapture(stream, ctx, recorder, mediaType)

    const resampler = new Resampler(ctx.sampleRate, SAMPLE_RATE)
    const tap = new AudioWorkletNode(ctx, 'hushscribe-tap', { numberOfInputs: 1, numberOfOutputs: 0 })
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => cap.add(resampler.push(e.data))
    // Only the sound goes to the tap: nothing is played back through the speakers.
    ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(tap)
    await ctx.resume()

    recorder.ondataavailable = (e) => e.data.size && cap.recorded.push(e.data)
    // In slices, so a long recording isn't held in one buffer by the browser.
    recorder.start(1000)
    return cap
  }

  private add(data: Float32Array) {
    if (!data.length) return
    this.chunks.push({ start: this.total, data })
    this.total += data.length
    let peak = 0
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]))
    this.level = Math.max(peak, this.level * 0.9)
  }

  /** 16 kHz samples captured so far. */
  get samples() {
    return this.total
  }

  /** Samples [from, to) as one array. Samples dropped earlier read as silence. */
  read(from: number, to: number): Float32Array {
    const out = new Float32Array(Math.max(0, to - from))
    for (const c of this.chunks) {
      const end = c.start + c.data.length
      if (end <= from || c.start >= to) continue
      const a = Math.max(from, c.start)
      const b = Math.min(to, end)
      out.set(c.data.subarray(a - c.start, b - c.start), a - from)
    }
    return out
  }

  /** Forget samples before `sample`: they've been transcribed. */
  drop(sample: number) {
    while (this.chunks.length && this.chunks[0].start + this.chunks[0].data.length <= sample) this.chunks.shift()
  }

  /** Stop listening and recording. Resolves with the recording. */
  stop(): Promise<Blob> {
    this.stopped ??= new Promise<Blob>((resolve) => {
      const done = () => resolve(new Blob(this.recorded, { type: this.mediaType }))
      if (this.recorder.state === 'inactive') return done()
      this.recorder.onstop = done
      this.recorder.stop()
    }).finally(() => {
      for (const t of this.stream.getTracks()) t.stop()
      void this.ctx.close()
    })
    return this.stopped
  }
}
