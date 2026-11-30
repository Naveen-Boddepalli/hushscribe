import { wrapLines } from './rules'
import type { Segment, SubtitleRules } from './types'

/** 3723.5 → "01:02:03,500" (SRT) or "01:02:03.500" (VTT). */
export function formatTimestamp(seconds: number, separator: ',' | '.'): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000))
  const ms = totalMs % 1000
  const totalS = Math.floor(totalMs / 1000)
  const s = totalS % 60
  const m = Math.floor(totalS / 60) % 60
  const h = Math.floor(totalS / 3600)
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}${separator}${pad(ms, 3)}`
}

/** Short clock for the UI: 75 → "1:15", 3723 → "1:02:03". */
export function formatClock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds))
  const s = t % 60
  const m = Math.floor(t / 60) % 60
  const h = Math.floor(t / 3600)
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Non-empty cues; with rules, text is broken into display lines. */
const cues = (segments: Segment[], rules?: SubtitleRules) =>
  segments
    .map((s) => ({
      ...s,
      text: rules ? wrapLines(s.text, rules.maxCharsPerLine, rules.maxLines).join('\n') : s.text.trim(),
    }))
    .filter((s) => s.text.length > 0)

export function toTxt(segments: Segment[]): string {
  return cues(segments).map((s) => s.text).join('\n') + '\n'
}

export function toSrt(segments: Segment[], rules?: SubtitleRules): string {
  return cues(segments, rules)
    .map(
      (s, i) =>
        `${i + 1}\n${formatTimestamp(s.start, ',')} --> ${formatTimestamp(s.end, ',')}\n${s.text}\n`,
    )
    .join('\n')
}

export function toVtt(segments: Segment[], rules?: SubtitleRules): string {
  const body = cues(segments, rules)
    .map((s) => `${formatTimestamp(s.start, '.')} --> ${formatTimestamp(s.end, '.')}\n${s.text}\n`)
    .join('\n')
  return `WEBVTT\n\n${body}`
}

export type ExportFormat = 'txt' | 'srt' | 'vtt'

const builders: Record<ExportFormat, [(s: Segment[], r?: SubtitleRules) => string, string]> = {
  txt: [toTxt, 'text/plain'],
  srt: [toSrt, 'application/x-subrip'],
  vtt: [toVtt, 'text/vtt'],
}

export function downloadExport(segments: Segment[], format: ExportFormat, baseName: string, rules?: SubtitleRules) {
  const [build, mime] = builders[format]
  downloadBlob(new Blob([build(segments, rules)], { type: `${mime};charset=utf-8` }), `${stripExt(baseName)}.${format}`)
}

export const stripExt = (name: string) => name.replace(/\.[^.]+$/, '')

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
