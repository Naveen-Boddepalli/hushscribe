import { describe, expect, it } from 'vitest'
import { isMedia } from './launch'

const file = (name: string, type = '') => new File([new Uint8Array(1)], name, { type })

describe('isMedia', () => {
  it('accepts audio and video by type', () => {
    expect(isMedia(file('voice', 'audio/ogg'))).toBe(true)
    expect(isMedia(file('clip', 'video/mp4'))).toBe(true)
  })

  it('falls back to the extension when the type is missing', () => {
    expect(isMedia(file('Interview.M4A'))).toBe(true)
    expect(isMedia(file('reel.mov'))).toBe(true)
    expect(isMedia(file('memo.opus'))).toBe(true)
  })

  it('rejects other files', () => {
    expect(isMedia(file('notes.pdf', 'application/pdf'))).toBe(false)
    expect(isMedia(file('photo.jpg', 'image/jpeg'))).toBe(false)
    expect(isMedia(file('mp3'))).toBe(false)
  })
})
