import { Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Range } from '../ui/Range'
import {
  FONTS,
  PRESETS,
  fontCss,
  fontInfo,
  nearestWeight,
  type Aspect,
  type CaptionSettings,
  type CaptionStyle,
  type Fit,
  type Preset,
} from '../lib/captionStyle'
import { preloadFonts } from '../lib/fonts'

interface Props {
  settings: CaptionSettings
  onChange: (s: CaptionSettings) => void
  /** Speaker options only make sense once two or more speakers are found. */
  hasSpeakers?: boolean
}

const STORE = 'hushscribe.presets'

function loadSaved(): Preset[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

const same = (a: CaptionStyle, b: CaptionStyle) =>
  (Object.keys(a) as (keyof CaptionStyle)[]).every((k) => k === 'x' || k === 'y' || k === 'speakerColors' || k === 'speakerNames' || a[k] === b[k])

const POSITIONS: [string, number][] = [
  ['Top', 0.15],
  ['Middle', 0.5],
  ['Bottom', 0.82],
]
const ASPECTS: [Aspect, string][] = [
  ['original', 'Original shape'],
  ['9:16', '9:16 vertical (Reels, Shorts, TikTok)'],
  ['1:1', '1:1 square'],
  ['4:5', '4:5 portrait'],
  ['16:9', '16:9 landscape (YouTube)'],
]
const FITS: [Fit, string][] = [
  ['crop', 'Crop to fill'],
  ['blur', 'Fit, blurred background'],
  ['pad', 'Fit, black bars'],
]

/** A tiny rendering of a preset's look for its button. */
function Swatch({ style }: { style: CaptionStyle }) {
  const css: React.CSSProperties = {
    font: fontCss(style, 15),
    color: style.color,
    textTransform: style.uppercase ? 'uppercase' : undefined,
    WebkitTextStroke: style.outline ? `${Math.min(2, style.outline / 12)}px ${style.outlineColor}` : undefined,
    paintOrder: 'stroke fill',
    textShadow: style.shadow ? `0 2px ${Math.min(8, style.shadow / 6)}px ${style.shadowColor}` : undefined,
    background: style.box ? `color-mix(in srgb, ${style.boxColor} ${Math.round(style.boxOpacity * 100)}%, transparent)` : undefined,
    padding: style.box ? '1px 5px' : undefined,
    borderRadius: 3,
  }
  return (
    <span className="preset-swatch" style={css}>
      Aa <span style={style.highlight !== 'none' ? { color: style.highlightColor } : undefined}>Bb</span>
    </span>
  )
}

/** Caption look (presets, font, colours, position) and the export frame shape. */
export function CaptionPanel({ settings, onChange, hasSpeakers }: Props) {
  const { style, framing } = settings
  const [saved, setSaved] = useState(loadSaved)
  const [naming, setNaming] = useState<string | null>(null)

  // Fetch all bundled fonts once so every preset also works offline later.
  useEffect(preloadFonts, [])

  const set = (patch: Partial<CaptionStyle>) => onChange({ ...settings, style: { ...style, ...patch } })
  const setFrame = (patch: Partial<CaptionSettings['framing']>) => onChange({ ...settings, framing: { ...framing, ...patch } })
  const apply = (p: Preset) => set({ ...p.style, speakerColors: style.speakerColors, speakerNames: style.speakerNames })
  const persist = (list: Preset[]) => {
    setSaved(list)
    localStorage.setItem(STORE, JSON.stringify(list))
  }
  const font = fontInfo(style.font)

  return (
    <section className="panel captions-panel">

      <div className="presets" role="group" aria-label="Presets">
        {[...PRESETS, ...saved].map((p, i) => {
          const mine = i >= PRESETS.length
          return (
            <span key={`${mine ? 'u' : 'b'}${p.name}`} className={`preset${same(p.style, style) ? ' on' : ''}`}>
              <button onClick={() => apply(p)} aria-pressed={same(p.style, style)} title={`Apply the ${p.name} style`}>
                <Swatch style={p.style} />
                <span className="preset-name-l">{p.name}</span>
              </button>
              {mine && (
                <button
                  className="preset-del"
                  aria-label={`Delete preset ${p.name}`}
                  title="Delete this preset"
                  onClick={() => persist(saved.filter((x) => x !== p))}
                >
                  <X />
                </button>
              )}
            </span>
          )
        })}
        {naming === null ? (
          <button className="preset-save" onClick={() => setNaming('')} title="Save the current look as a preset">
            <Plus /> Save
          </button>
        ) : (
          <form
            className="preset-name"
            onSubmit={(e) => {
              e.preventDefault()
              const name = naming.trim()
              if (name) persist([...saved.filter((p) => p.name !== name), { name, style: { ...style } }])
              setNaming(null)
            }}
          >
            <input autoFocus placeholder="Preset name" value={naming} maxLength={30} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNaming(null)} />
            <button type="submit" className="primary">
              Save
            </button>
          </form>
        )}
      </div>

      <div className="cap-section">
      <h4>Text</h4>
      <div className="cap-grid">
        <label className="small">
          Words on screen
          <select value={style.wordsPerCaption} onChange={(e) => set({ wordsPerCaption: Number(e.target.value) })}>
            <option value={0}>Whole lines</option>
            <option value={1}>1 word</option>
            <option value={2}>2 words</option>
            <option value={3}>3 words</option>
            <option value={5}>Up to 5 words</option>
          </select>
        </label>
        <label className="small">
          Highlight spoken word
          <select value={style.highlight} onChange={(e) => set({ highlight: e.target.value as CaptionStyle['highlight'] })}>
            <option value="none">Off</option>
            <option value="color">Colour</option>
            <option value="scale">Pop (colour + grow)</option>
            <option value="box">Box behind word</option>
          </select>
        </label>
        <label className="small">
          Font
          <select value={style.font} onChange={(e) => set({ font: e.target.value, weight: nearestWeight(e.target.value, style.weight) })}>
            {FONTS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          Weight
          <select value={nearestWeight(style.font, style.weight)} disabled={font.weights.length < 2} onChange={(e) => set({ weight: Number(e.target.value) })}>
            {font.weights.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          Size
          <Range min={3} max={14} step={0.25} value={style.size} onChange={(e) => set({ size: Number(e.target.value) })} />
        </label>
        <label className="small">
          Line width
          <Range min={0.4} max={0.96} step={0.01} value={style.maxWidth} onChange={(e) => set({ maxWidth: Number(e.target.value) })} />
        </label>
        <label className="small row">
          <input type="checkbox" checked={style.uppercase} onChange={(e) => set({ uppercase: e.target.checked })} /> ALL CAPS
        </label>
        <label className="small row" title={hasSpeakers ? undefined : 'Find speakers first (Speakers panel)'}>
          <input type="checkbox" disabled={!hasSpeakers} checked={style.speakerColors} onChange={(e) => set({ speakerColors: e.target.checked })} /> Colour by speaker
        </label>
        <label className="small row" title={hasSpeakers ? undefined : 'Find speakers first (Speakers panel)'}>
          <input type="checkbox" disabled={!hasSpeakers} checked={style.speakerNames} onChange={(e) => set({ speakerNames: e.target.checked })} /> Speaker names
        </label>
      </div>
      </div>

      <div className="cap-section">
      <h4>Colour and effects</h4>
      <div className="cap-grid">

        <label className="small color">
          Text
          <input type="color" value={style.color} onChange={(e) => set({ color: e.target.value })} />
        </label>
        <label className="small color">
          Highlight
          <input type="color" value={style.highlightColor} disabled={style.highlight === 'none'} onChange={(e) => set({ highlightColor: e.target.value })} />
        </label>
        <label className="small color">
          Outline
          <input type="color" value={style.outlineColor} onChange={(e) => set({ outlineColor: e.target.value })} />
          <Range min={0} max={40} value={style.outline} onChange={(e) => set({ outline: Number(e.target.value) })} aria-label="Outline width" />
        </label>
        <label className="small color">
          Shadow
          <input type="color" value={style.shadowColor} onChange={(e) => set({ shadowColor: e.target.value })} />
          <Range min={0} max={60} value={style.shadow} onChange={(e) => set({ shadow: Number(e.target.value) })} aria-label="Shadow size" />
        </label>
        <label className="small color">
          <span className="row">
            <input type="checkbox" checked={style.box} onChange={(e) => set({ box: e.target.checked })} /> Box
          </span>
          <input type="color" value={style.boxColor} disabled={!style.box} onChange={(e) => set({ boxColor: e.target.value })} />
          <Range
            min={0.1}
            max={1}
            step={0.05}
            value={style.boxOpacity}
            disabled={!style.box}
            onChange={(e) => set({ boxOpacity: Number(e.target.value) })}
            aria-label="Box opacity"
          />
        </label>
      </div>
      </div>

      <div className="cap-section">
      <h4>Position and shape</h4>
      <div className="cap-grid">
        <div className="small positions">
          Position
          <span>
            {POSITIONS.map(([label, y]) => (
              <button key={label} className={Math.abs(style.y - y) < 0.02 && style.x === 0.5 ? 'on' : ''} onClick={() => set({ x: 0.5, y })}>
                {label}
              </button>
            ))}
          </span>
        </div>
        <label className="small">
          Video shape
          <select value={framing.aspect} onChange={(e) => setFrame({ aspect: e.target.value as Aspect })}>
            {ASPECTS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {framing.aspect !== 'original' && (
          <label className="small">
            Fill
            <select value={framing.fit} onChange={(e) => setFrame({ fit: e.target.value as Fit })}>
              {FITS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {framing.aspect !== 'original' && framing.fit === 'crop' && (
          <label className="small">
            Keep which part
            <Range min={0} max={1} step={0.01} value={framing.focus} onChange={(e) => setFrame({ focus: Number(e.target.value) })} />
          </label>
        )}
      </div>
      <p className="hint">Tip: drag the caption on the video to place it anywhere.</p>
      </div>
    </section>
  )
}
