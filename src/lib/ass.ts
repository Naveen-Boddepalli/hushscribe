import { fontInfo, nearestWeight, type CaptionStyle } from './captionStyle'
import { buildCues, type Cue } from './cues'
import { speakerName } from './speakers'
import type { Segment, Speaker } from './types'
import { wrapLines } from './wrap'

/** '#rrggbb' + opacity → ASS '&HAABBGGRR' (ASS alpha 00 is opaque). */
export function assColor(hex: string, opacity = 1): string {
  const h = hex.replace('#', '').padEnd(6, '0')
  const a = Math.round((1 - opacity) * 255)
  const hx = (n: number) => n.toString(16).padStart(2, '0').toUpperCase()
  return `&H${hx(a)}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase()
}

/** Seconds → H:MM:SS.cc */
export function assTime(t: number): string {
  const cs = Math.max(0, Math.round(t * 100))
  const h = Math.floor(cs / 360000)
  const m = Math.floor(cs / 6000) % 60
  const s = Math.floor(cs / 100) % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

// Braces and backslashes start override tags in ASS.
const escape = (t: string) => t.replace(/\\/g, '/').replace(/\{/g, '(').replace(/\}/g, ')')

/** Words of a cue split into display lines (by an average character width). */
function cueLines(cue: Cue, style: CaptionStyle, width: number, px: number): string[][] {
  const words = cue.words.map((w) => escape(style.uppercase ? w.text.trim().toUpperCase() : w.text.trim()))
  // Text without spaces (Chinese, Japanese) stays on one line; the player wraps it.
  if (cue.words.some((w, i) => i > 0 && !/^\s/.test(w.text))) return [[words.join('')]]
  const maxChars = Math.max(4, Math.floor((style.maxWidth * width) / (px * 0.55)))
  const lines = wrapLines(words.join(' '), maxChars, 99)
  const out: string[][] = []
  let i = 0
  for (const l of lines) {
    const n = l.split(' ').length
    out.push(words.slice(i, i + n))
    i += n
  }
  return out
}

/**
 * Styled subtitles (Advanced SubStation Alpha) matching the burned-in look as
 * closely as ASS allows, for editors such as Premiere, DaVinci Resolve,
 * Aegisub or VLC. The highlighted word is written as one event per word.
 */
export function toAss(segments: Segment[], style: CaptionStyle, width = 1920, height = 1080, speakers?: Speaker[]): string {
  const px = Math.round((style.size / 100) * Math.min(width, height))
  const font = fontInfo(style.font)
  const fontName = font.family.replace(/ Variable$/, '')
  const bold = nearestWeight(font.key, style.weight) >= 600 ? -1 : 0
  const outline = +((style.outline / 100) * px * 0.5).toFixed(1)
  const shadow = +((style.shadow / 100) * px * 0.25).toFixed(1)
  const borderStyle = style.box ? 3 : 1
  // In box mode ASS draws the box with the outline colour; the outline width is its padding.
  const outlineColour = style.box ? assColor(style.boxColor, style.boxOpacity) : assColor(style.outlineColor)
  const backColour = assColor(style.shadowColor, style.shadow > 0 ? 0.6 : 0)
  const margin = Math.round((width * (1 - style.maxWidth)) / 2)
  const pos = `{\\an5\\pos(${Math.round(style.x * width)},${Math.round(style.y * height)})}`

  const noAlpha = (hex: string) => assColor(hex).slice(0, 2) + assColor(hex).slice(4) // &HBBGGRR
  const hl = noAlpha(style.highlightColor)
  const render = (cue: Cue, lines: string[][], active: number) => {
    // Speaker colour applies to the whole caption; after a highlighted word, reset back to it.
    const base = cue.color ? `\\c${noAlpha(cue.color)}&` : ''
    const back = `{\\r${base}}`
    const mark = (w: string) => {
      if (style.highlight === 'color') return `{\\c${hl}&}${w}${back}`
      if (style.highlight === 'scale') return `{\\c${hl}&\\fscx114\\fscy114}${w}${back}`
      // A thick outline in the highlight colour reads as a box behind the word.
      if (style.highlight === 'box') return `{\\3c${hl}&\\bord${Math.round(px * 0.18)}\\shad0}${w}${back}`
      return w
    }
    let n = 0
    const body = lines.map((l) => l.map((w) => (n++ === active ? mark(w) : w)).join(' ')).join('\\N')
    const label = cue.label ? `{\\fs${Math.round(px * 0.55)}}${escape(style.uppercase ? cue.label.toUpperCase() : cue.label)}\\N${back}` : ''
    return (base ? `{${base}}` : '') + label + body
  }

  const events: string[] = []
  const add = (start: number, end: number, text: string, name: string) => {
    if (end - start >= 0.01) events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,${name.replace(/,/g, ' ')},0,0,0,,${pos}${text}`)
  }
  const who = { speakers, colors: style.speakerColors, names: style.speakerNames }
  for (const cue of buildCues(segments, style.wordsPerCaption, who)) {
    // The actor field names the speaker, which editors like Aegisub can filter on.
    const name = speakerName(speakers, cue.speaker)
    const lines = cueLines(cue, style, width, px)
    const perWord = style.highlight !== 'none' && lines.flat().length === cue.words.length
    if (!perWord) {
      add(cue.start, cue.end, render(cue, lines, -1), name)
      continue
    }
    if (cue.words[0].start > cue.start) add(cue.start, cue.words[0].start, render(cue, lines, -1), name)
    cue.words.forEach((w, i) => {
      const from = Math.max(cue.start, w.start)
      const to = i + 1 < cue.words.length ? cue.words[i + 1].start : cue.end
      add(from, Math.min(to, cue.end), render(cue, lines, i), name)
    })
  }

  return [
    '[Script Info]',
    '; Made with Hushscribe',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${px},${assColor(style.color)},${assColor(style.highlightColor)},${outlineColour},${backColour},${bold},0,0,0,100,100,0,0,${borderStyle},${style.box ? Math.round(px * 0.3) : outline},${shadow},5,${margin},${margin},0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n')
}
