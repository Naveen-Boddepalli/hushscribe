import { useEffect, type RefObject } from 'react'
import { wordAt, wordOffsets } from '../lib/find'
import type { Segment } from '../lib/types'

// The CSS Custom Highlight API paints over text without touching the DOM, so
// it never disturbs the caret in an editable line. Missing in older browsers.
const highlights = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights
const HighlightCtor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight

/** Line on screen at time t (segments sorted by start). */
function lineAt(segments: Segment[], t: number): Segment | null {
  let lo = 0
  let hi = segments.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (segments[mid].start <= t) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans >= 0 ? segments[ans] : null
}

/**
 * Highlight the word being spoken in the transcript, smoothly while playing
 * (every animation frame) and once after each seek or pause.
 */
export function useKaraoke(media: RefObject<HTMLMediaElement | null>, segments: Segment[], root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const m = media.current
    if (!m || !highlights || !HighlightCtor) return
    let raf = 0
    let shown = ''

    const update = () => {
      const t = m.currentTime
      const seg = lineAt(segments, t)
      let key = ''
      let range: Range | null = null
      if (seg?.words?.length) {
        const i = wordAt(seg.words, t)
        const el = root.current?.querySelector<HTMLElement>(`[data-id="${seg.id}"] .text`)
        const node = el?.firstChild
        // Skip a line that's being edited: its text may no longer match.
        if (i >= 0 && el && node?.nodeType === Node.TEXT_NODE && document.activeElement !== el && el.textContent === seg.text) {
          const o = wordOffsets(seg.text, seg.words).find((x) => x.word === seg.words![i])
          if (o) {
            key = `${seg.id}:${o.from}`
            if (key !== shown) {
              range = document.createRange()
              range.setStart(node, o.from)
              range.setEnd(node, o.to)
            }
          }
        }
      }
      if (key === shown) return
      shown = key
      if (range) highlights.set('karaoke', new HighlightCtor(range))
      else highlights.delete('karaoke')
    }

    const loop = () => {
      update()
      raf = requestAnimationFrame(loop)
    }
    const play = () => {
      cancelAnimationFrame(raf)
      loop()
    }
    const stop = () => {
      cancelAnimationFrame(raf)
      update()
    }
    m.addEventListener('play', play)
    m.addEventListener('pause', stop)
    m.addEventListener('seeked', stop)
    // Fallback when animation frames are paused (background or hidden view).
    m.addEventListener('timeupdate', update)
    if (m.paused) update()
    else play()
    return () => {
      cancelAnimationFrame(raf)
      m.removeEventListener('play', play)
      m.removeEventListener('pause', stop)
      m.removeEventListener('seeked', stop)
      m.removeEventListener('timeupdate', update)
      highlights.delete('karaoke')
    }
  }, [media, segments, root])
}
