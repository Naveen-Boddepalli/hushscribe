/**
 * Rewrite a browser recording without re-encoding it. MediaRecorder's WebM has
 * no duration or seek index, so players show no length and seek slowly; a
 * copy through Mediabunny adds both. Returns the original if that fails.
 */
export async function remux(blob: Blob): Promise<Blob> {
  try {
    const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, WebMOutputFormat } = await import('mediabunny')
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    const mp4 = blob.type.endsWith('mp4')
    const target = new BufferTarget()
    const output = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target })
    const conversion = await Conversion.init({ input, output })
    if (!conversion.isValid) return blob
    await conversion.execute()
    return new Blob([target.buffer!], { type: blob.type })
  } catch (err) {
    console.warn('Could not tidy the recording; keeping it as recorded', err)
    return blob
  }
}
