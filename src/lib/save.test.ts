import { afterEach, describe, expect, it, vi } from 'vitest'
import { canChooseFolder, chooseDestination, saveBlob, writeTo } from './save'

const KIND = { description: 'SubRip subtitles', mime: 'application/x-subrip;charset=utf-8', ext: 'srt' }
const g = globalThis as Record<string, unknown>

/** A stand-in for a picked file that records what was written to it. */
function fakeHandle(name: string) {
  const written: unknown[] = []
  const out = { write: vi.fn(async (d: unknown) => void written.push(d)), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) }
  return { handle: { name, createWritable: async () => out }, out, written }
}

afterEach(() => {
  delete g.showSaveFilePicker
})

describe('save', () => {
  it('downloads when the browser has no save dialog', async () => {
    expect(canChooseFolder()).toBe(false)
    expect(await chooseDestination('talk.srt', KIND)).toEqual({ download: 'talk.srt' })
  })

  it('asks for a file with the right name and type, then writes to it', async () => {
    const { handle, out, written } = fakeHandle('talk (final).srt')
    const pick = vi.fn(async () => handle)
    g.showSaveFilePicker = pick
    expect(canChooseFolder()).toBe(true)

    const blob = new Blob(['1\n00:00:00,000 --> 00:00:01,000\nHi\n'])
    const r = await saveBlob(blob, 'talk.srt', KIND)

    expect(pick).toHaveBeenCalledWith({
      id: 'hushscribe-export',
      startIn: 'downloads',
      suggestedName: 'talk.srt',
      types: [{ description: 'SubRip subtitles', accept: { 'application/x-subrip': ['.srt'] } }],
    })
    expect(written).toEqual([blob])
    expect(out.close).toHaveBeenCalled()
    // The name the user typed in the dialog, not the suggested one.
    expect(r).toEqual({ saved: 'talk (final).srt', where: 'file' })
  })

  it('does nothing when the dialog is closed', async () => {
    g.showSaveFilePicker = async () => {
      throw new DOMException('The user aborted a request.', 'AbortError')
    }
    expect(await chooseDestination('talk.srt', KIND)).toBeNull()
    expect(await saveBlob(new Blob(['x']), 'talk.srt', KIND)).toEqual({ cancelled: true })
  })

  it('falls back to a download if the dialog is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    g.showSaveFilePicker = async () => {
      throw new DOMException('Must be handling a user gesture.', 'SecurityError')
    }
    expect(await chooseDestination('talk.srt', KIND)).toEqual({ download: 'talk.srt' })
  })

  it('aborts the write if it fails, so no half-written file is kept', async () => {
    const { handle, out } = fakeHandle('talk.srt')
    out.write.mockRejectedValueOnce(new Error('disk full'))
    await expect(writeTo({ handle: handle as unknown as FileSystemFileHandle }, new Blob(['x']))).rejects.toThrow('disk full')
    expect(out.abort).toHaveBeenCalled()
    expect(out.close).not.toHaveBeenCalled()
  })
})
