/** How burned-in captions look. Sizes are relative to the frame, so a style
 *  looks the same in the small preview and the full-size export. */
export interface CaptionStyle {
  /** Key into FONTS. */
  font: string
  weight: number
  /** Font size as a percentage of the frame's shorter side. */
  size: number
  uppercase: boolean
  color: string
  /** How the word being spoken stands out. */
  highlight: 'none' | 'color' | 'scale' | 'box'
  highlightColor: string
  /** Outline width as a percentage of the font size (0 = none). */
  outline: number
  outlineColor: string
  /** Shadow blur as a percentage of the font size (0 = none). */
  shadow: number
  shadowColor: string
  /** Background box behind each line. */
  box: boolean
  boxColor: string
  /** 0–1. */
  boxOpacity: number
  /** Centre of the caption block, as fractions of the frame (0–1). */
  x: number
  y: number
  /** Widest a line may get, as a fraction of the frame width. */
  maxWidth: number
  /** Words on screen at once: 0 shows whole transcript lines. */
  wordsPerCaption: number
  /** Each speaker's captions in their own colour (once speakers are found). */
  speakerColors: boolean
  /** The speaker's name above the first caption of each turn. */
  speakerNames: boolean
}

export interface FontInfo {
  key: string
  label: string
  /** CSS family name, as registered by the bundled @font-face rules. */
  family: string
  weights: number[]
}

/** Open-licence fonts bundled with the app (all SIL OFL 1.1, via Fontsource). */
export const FONTS: FontInfo[] = [
  { key: 'inter', label: 'Inter', family: 'Inter Variable', weights: [400, 500, 600, 700, 800, 900] },
  { key: 'montserrat', label: 'Montserrat', family: 'Montserrat Variable', weights: [400, 500, 600, 700, 800, 900] },
  { key: 'poppins', label: 'Poppins', family: 'Poppins', weights: [600, 800] },
  { key: 'anton', label: 'Anton', family: 'Anton', weights: [400] },
  { key: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', weights: [400] },
  { key: 'bangers', label: 'Bangers', family: 'Bangers', weights: [400] },
  { key: 'lora', label: 'Lora (serif)', family: 'Lora Variable', weights: [400, 500, 600, 700] },
]

export const fontInfo = (key: string) => FONTS.find((f) => f.key === key) ?? FONTS[0]

/** The bundled weight closest to the one asked for. */
export function nearestWeight(key: string, weight: number): number {
  return fontInfo(key).weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a))
}

/** CSS font shorthand; falls back to system fonts for scripts the font lacks. */
export function fontCss(style: CaptionStyle, px: number): string {
  const f = fontInfo(style.font)
  return `${nearestWeight(f.key, style.weight)} ${px}px "${f.family}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
}

const base: CaptionStyle = {
  font: 'inter',
  weight: 700,
  size: 6.5,
  uppercase: false,
  color: '#ffffff',
  highlight: 'none',
  highlightColor: '#ffd400',
  outline: 14,
  outlineColor: '#000000',
  shadow: 0,
  shadowColor: '#000000',
  box: false,
  boxColor: '#000000',
  boxOpacity: 0.7,
  x: 0.5,
  y: 0.8,
  maxWidth: 0.84,
  wordsPerCaption: 0,
  speakerColors: false,
  speakerNames: false,
}

export interface Preset {
  name: string
  style: CaptionStyle
}

export const PRESETS: Preset[] = [
  { name: 'Clean', style: { ...base } },
  {
    name: 'Bold creator',
    style: { ...base, font: 'montserrat', weight: 900, size: 8.5, uppercase: true, outline: 22, highlight: 'scale', highlightColor: '#ffd400', y: 0.68, maxWidth: 0.8, wordsPerCaption: 3 },
  },
  {
    name: 'Karaoke',
    style: { ...base, font: 'poppins', weight: 800, size: 7, outline: 16, highlight: 'color', highlightColor: '#39ff7a', y: 0.75 },
  },
  {
    name: 'Minimal',
    style: { ...base, weight: 500, size: 5.2, outline: 0, shadow: 30, shadowColor: '#000000', y: 0.86 },
  },
  {
    name: 'Boxed',
    style: { ...base, weight: 600, size: 5.8, outline: 0, box: true, boxColor: '#000000', boxOpacity: 0.72, y: 0.84 },
  },
  {
    name: 'Punch',
    style: { ...base, font: 'anton', weight: 400, size: 11, uppercase: true, outline: 18, shadow: 20, highlight: 'color', highlightColor: '#ff3b5c', y: 0.6, maxWidth: 0.86, wordsPerCaption: 1 },
  },
  {
    name: 'Highlighter',
    style: { ...base, font: 'montserrat', weight: 800, size: 7.5, outline: 0, shadow: 18, highlight: 'box', highlightColor: '#7c4dff', y: 0.7, wordsPerCaption: 3 },
  },
  {
    name: 'Comic',
    style: { ...base, font: 'bangers', weight: 400, size: 9.5, outline: 20, color: '#fff36b', highlight: 'scale', highlightColor: '#ffffff', y: 0.7, wordsPerCaption: 2 },
  },
]

export const DEFAULT_STYLE = PRESETS[0].style

export type Aspect = 'original' | '9:16' | '1:1' | '4:5' | '16:9'
export type Fit = 'crop' | 'pad' | 'blur'

/** Output framing: keep the video as it is, or crop / pad it to a new shape. */
export interface Framing {
  aspect: Aspect
  fit: Fit
  /** Which part of the picture to keep when cropping (0 = left/top, 1 = right/bottom). */
  focus: number
}

export const DEFAULT_FRAMING: Framing = { aspect: 'original', fit: 'crop', focus: 0.5 }

/** Caption settings stored with a project. */
export interface CaptionSettings {
  style: CaptionStyle
  framing: Framing
}

/** Fill in fields added after a project was saved. */
export function withDefaults(s?: Partial<CaptionSettings>): CaptionSettings {
  return { style: { ...DEFAULT_STYLE, ...s?.style }, framing: { ...DEFAULT_FRAMING, ...s?.framing } }
}

/** '#rrggbb' + opacity → 'rgba(…)'. */
export function rgba(hex: string, alpha = 1): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}
