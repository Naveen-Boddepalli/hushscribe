import { useEffect, type RefObject } from 'react'
import { cutAt, type Cut } from '../lib/cuts'

/**
 * Jump over cut parts while the recording plays, so you hear the edited
 * version. Checked every animation frame while playing. A part you seek into
 * on purpose (clicking a cut line, say) plays, so you can still hear it.
 */
export function useSkipCuts(media: RefObject<HTMLMediaElement | null>, cuts: readonly Cut[], enabled: boolean) {
  useEffect(() => {
    const m = media.current
    if (!m || !enabled || !cuts.length) return
    let raf = 0
    // The cut a seek landed in: it plays until playback leaves it.
    let allowed: Cut | null = cutAt(cuts, m.currentTime)

    const check = () => {
      if (m.paused || m.seeking) return
      const c = cutAt(cuts, m.currentTime)
      if (!c) allowed = null
      else if (c !== allowed) m.currentTime = Math.min(c.end, m.duration || c.end)
    }
    const loop = () => {
      check()
      raf = requestAnimationFrame(loop)
    }
    const play = () => {
      cancelAnimationFrame(raf)
      loop()
    }
    const stop = () => cancelAnimationFrame(raf)
    const seeking = () => {
      const c = cutAt(cuts, m.currentTime)
      // Our own jump lands at a cut's end, which is never inside a cut.
      allowed = c
    }
    m.addEventListener('play', play)
    m.addEventListener('pause', stop)
    m.addEventListener('seeking', seeking)
    // Fallback when animation frames are paused (background tab).
    m.addEventListener('timeupdate', check)
    if (!m.paused) play()
    return () => {
      cancelAnimationFrame(raf)
      m.removeEventListener('play', play)
      m.removeEventListener('pause', stop)
      m.removeEventListener('seeking', seeking)
      m.removeEventListener('timeupdate', check)
    }
  }, [media, cuts, enabled])
}
