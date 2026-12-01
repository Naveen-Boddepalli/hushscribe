import type { InputHTMLAttributes } from 'react'

/** A range input whose track fills up to the thumb (WebKit needs the fill as a CSS variable). */
export function Range({ min = 0, max = 100, value, style, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> & { min?: number; max?: number; value: number }) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return <input type="range" min={min} max={max} value={value} style={{ ...style, '--fill': `${Math.min(100, Math.max(0, pct))}%` } as React.CSSProperties} {...rest} />
}
