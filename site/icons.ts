import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  AudioLines,
  Captions,
  Check,
  ChevronDown,
  Clapperboard,
  FilePenLine,
  Infinity as InfinityIcon,
  Languages,
  Lock,
  Minus,
  ShieldCheck,
  Sparkles,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'

/**
 * The same icon set as the app, rendered to plain SVG at build time so the
 * static pages still ship no JavaScript.
 */
const ICONS: Record<string, LucideIcon> = {
  audio: AudioLines,
  captions: Captions,
  check: Check,
  chevron: ChevronDown,
  video: Clapperboard,
  edit: FilePenLine,
  infinity: InfinityIcon,
  languages: Languages,
  lock: Lock,
  minus: Minus,
  shield: ShieldCheck,
  sparkles: Sparkles,
  users: Users,
  offline: WifiOff,
}

export type IconName = keyof typeof ICONS

export const icon = (name: IconName, size = 18) => renderToStaticMarkup(createElement(ICONS[name], { size, 'aria-hidden': true }))

/** The Hushscribe mark: waveform bars on the indigo→violet tile, shared with favicon.svg. */
export const LOGO_GLYPH = `<g fill="#fff"><rect x="14" y="26" width="5" height="12" rx="2.5"/><rect x="23" y="18" width="5" height="28" rx="2.5"/><rect x="32" y="22" width="5" height="20" rx="2.5"/><rect x="41" y="28" width="5" height="8" rx="2.5"/></g><rect x="14" y="48" width="36" height="4" rx="2" fill="#fff" opacity=".7"/>`
export const logo = (size = 30) =>
  `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><defs><linearGradient id="hs-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c7bff"/><stop offset="1" stop-color="#a76dff"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#hs-g)"/>${LOGO_GLYPH}</svg>`
