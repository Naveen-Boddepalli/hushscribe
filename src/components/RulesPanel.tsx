import { ArrowDown, CircleCheck, TriangleAlert, Wand2 } from 'lucide-react'
import { DEFAULT_RULES, type SubtitleRules } from '../lib/types'

interface Props {
  rules: SubtitleRules
  issueCount: number
  disabled: boolean
  onChange: (rules: SubtitleRules) => void
  onFix: () => void
  onNext: () => void
}

const FIELDS: { key: keyof SubtitleRules; label: string; min: number; max: number; step: number }[] = [
  { key: 'maxCharsPerLine', label: 'Characters per line', min: 10, max: 80, step: 1 },
  { key: 'maxLines', label: 'Lines per subtitle', min: 1, max: 4, step: 1 },
  { key: 'minDuration', label: 'Shortest time on screen (s)', min: 0.2, max: 5, step: 0.1 },
  { key: 'maxDuration', label: 'Longest time on screen (s)', min: 1, max: 20, step: 0.5 },
  { key: 'maxCps', label: 'Reading speed (characters/s)', min: 5, max: 40, step: 1 },
]

/** Subtitle readability rules, with a count of lines that break them. */
export function RulesPanel({ rules, issueCount, disabled, onChange, onFix, onNext }: Props) {
  return (
    <section className="panel rules">
      <div className={`rules-status ${issueCount ? 'warn' : 'ok'}`}>
        {issueCount ? <TriangleAlert /> : <CircleCheck />}
        {issueCount ? `${issueCount} line${issueCount === 1 ? '' : 's'} to check` : 'All lines are easy to read'}
      </div>
      <div className="rules-grid">
        {FIELDS.map((f) => (
          <label key={f.key} className="small">
            {f.label}
            <input
              type="number"
              min={f.min}
              max={f.max}
              step={f.step}
              value={rules[f.key]}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (Number.isFinite(v) && v >= f.min && v <= f.max) onChange({ ...rules, [f.key]: v })
              }}
            />
          </label>
        ))}
      </div>
      <div className="rules-actions">
        <button className="primary" onClick={onFix} disabled={disabled || issueCount === 0} title="Split lines that are too long and give quick lines more time. Undo reverts it.">
          <Wand2 /> Fix lines
        </button>
        <button onClick={onNext} disabled={issueCount === 0}>
          <ArrowDown /> Next to check
        </button>
        <button className="link" onClick={() => onChange(DEFAULT_RULES)}>
          Reset
        </button>
      </div>
      <p className="hint">SRT and VTT exports break lines to fit these rules.</p>
    </section>
  )
}
