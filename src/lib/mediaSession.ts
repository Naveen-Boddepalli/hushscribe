// Media Session: media keys, headset buttons, the lock screen and the system's
// now-playing controls drive the open recording. Previous/next track jump
// between transcript lines, and the line being spoken shows under the title, so
// a long review can go on with the screen locked or the app in the background.

import type { Segment } from './types'

/** Within this many seconds of a line's start, "previous" goes to the line before. */
const RESTART_WINDOW = 2
const ARTWORK: MediaImage[] = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
]

/**
 * Where previous/next should go from time `t`: the start of the next line, or,
 * like a music player, the start of this line unless it only just began, in
 * which case the line before. Null when there is nowhere to go.
 */
export function lineTarget(segments: readonly Segment[], t: number, dir: 'previous' | 'next'): number | null {
  if (dir === 'next') return segments.find((s) => s.start > t + 0.05)?.start ?? null
  let i = -1
  for (let k = 0; k < segments.length && segments[k].start <= t; k++) i = k
  if (i < 0) return segments.length && t > 0 ? 0 : null
  if (t - segments[i].start > RESTART_WINDOW) return segments[i].start
  return i > 0 ? segments[i - 1].start : 0
}

/** Shorten a line for the one-line slot under the title. */
export function clip(text: string, max = 90): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`
}

const supported = () => typeof navigator !== 'undefined' && 'mediaSession' in navigator

let title = ''

/** Show the line being spoken under the title, or the app name between lines. */
export function showLine(text: string | null | undefined) {
  if (!supported() || !title) return
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist: text ? clip(text) : 'Hushscribe', album: 'Hushscribe', artwork: ARTWORK })
}

/**
 * Hand `media` to the system's media controls. `segments` is read on every
 * key press so edits are picked up. Returns a function that disconnects.
 */
export function connectMediaSession(media: HTMLMediaElement, name: string, segments: () => readonly Segment[]): () => void {
  if (!supported()) return () => {}
  const ms = navigator.mediaSession
  title = name
  showLine(null)

  const position = () => {
    if (!ms.setPositionState || !Number.isFinite(media.duration) || media.duration <= 0) return
    try {
      ms.setPositionState({ duration: media.duration, playbackRate: media.playbackRate || 1, position: Math.min(media.currentTime, media.duration) })
    } catch {
      // Out-of-range values throw; the next event sends a valid state.
    }
  }
  const state = () => {
    ms.playbackState = media.paused ? 'paused' : 'playing'
    position()
  }
  const go = (t: number) => {
    media.currentTime = Math.max(0, Math.min(t, Number.isFinite(media.duration) ? media.duration : t))
    position()
  }

  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => void media.play()],
    ['pause', () => media.pause()],
    ['stop', () => (media.pause(), go(0))],
    ['seekbackward', (d) => go(media.currentTime - (d.seekOffset ?? 5))],
    ['seekforward', (d) => go(media.currentTime + (d.seekOffset ?? 5))],
    [
      'seekto',
      (d) => {
        if (d.seekTime == null) return
        if (d.fastSeek && 'fastSeek' in media) media.fastSeek(d.seekTime)
        else go(d.seekTime)
      },
    ],
    [
      'previoustrack',
      () => {
        const t = lineTarget(segments(), media.currentTime, 'previous')
        if (t != null) go(t)
      },
    ],
    [
      'nexttrack',
      () => {
        const t = lineTarget(segments(), media.currentTime, 'next')
        if (t != null) go(t)
      },
    ],
  ]
  for (const [action, fn] of handlers) {
    try {
      ms.setActionHandler(action, fn)
    } catch {
      // This browser doesn't know the action (older Safari and Firefox lack some).
    }
  }

  const events = ['play', 'pause', 'ratechange', 'seeked', 'durationchange', 'loadedmetadata'] as const
  for (const e of events) media.addEventListener(e, state)
  state()

  return () => {
    for (const e of events) media.removeEventListener(e, state)
    for (const [action] of handlers) {
      try {
        ms.setActionHandler(action, null)
      } catch {
        // Unsupported action, nothing was set.
      }
    }
    title = ''
    ms.metadata = null
    ms.playbackState = 'none'
  }
}
