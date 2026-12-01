import { wrapLines } from './rules'
import type { Segment, Speaker, SubtitleRules } from './types'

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

const nameOf = (speakers: Speaker[] | undefined, id?: string) => (id && speakers?.find((x) => x.id === id)?.name) || ''

/**
 * Non-empty cues; with rules, text is broken into display lines. With
 * speakers, the first cue of each turn starts with the speaker's name.
 */
const cues = (segments: Segment[], rules?: SubtitleRules, speakers?: Speaker[]) => {
  const list = segments.filter((s) => s.text.trim().length > 0)
  return list.map((s, i) => {
    const name = speakers && s.speaker !== list[i - 1]?.speaker ? nameOf(speakers, s.speaker) : ''
    const text = (name ? `${name}: ` : '') + s.text.trim()
    return { ...s, text: rules ? wrapLines(text, rules.maxCharsPerLine, rules.maxLines).join('\n') : text }
  })
}

/** Plain text; with speakers, one paragraph per turn headed by name and time. */
export function toTxt(segments: Segment[], _rules?: SubtitleRules, speakers?: Speaker[]): string {
  const list = segments.filter((s) => s.text.trim().length > 0)
  if (!speakers?.length || !list.some((s) => s.speaker)) return list.map((s) => s.text.trim()).join('\n') + '\n'
  const paras: string[] = []
  list.forEach((s, i) => {
    if (i > 0 && s.speaker === list[i - 1].speaker) paras[paras.length - 1] += ` ${s.text.trim()}`
    else paras.push(`${nameOf(speakers, s.speaker) || 'Unknown'} (${formatClock(s.start)})\n${s.text.trim()}`)
  })
  return paras.join('\n\n') + '\n'
}

export function toSrt(segments: Segment[], rules?: SubtitleRules, speakers?: Speaker[]): string {
  return cues(segments, rules, speakers)
    .map(
      (s, i) =>
        `${i + 1}\n${formatTimestamp(s.start, ',')} --> ${formatTimestamp(s.end, ',')}\n${s.text}\n`,
    )
    .join('\n')
}

const escapeVtt = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** WebVTT; speakers are written as voice spans (<v Name>), which players understand. */
export function toVtt(segments: Segment[], rules?: SubtitleRules, speakers?: Speaker[]): string {
  const body = cues(segments, rules)
    .map((s) => {
      const name = nameOf(speakers, s.speaker)
      const text = name ? `<v ${escapeVtt(name)}>${escapeVtt(s.text)}` : escapeVtt(s.text)
      return `${formatTimestamp(s.start, '.')} --> ${formatTimestamp(s.end, '.')}\n${text}\n`
    })
    .join('\n')
  return `WEBVTT\n\n${body}`
}

export type ExportFormat = 'txt' | 'srt' | 'vtt'

const builders: Record<ExportFormat, [(s: Segment[], r?: SubtitleRules, sp?: Speaker[]) => string, string]> = {
  txt: [toTxt, 'text/plain'],
  srt: [toSrt, 'application/x-subrip'],
  vtt: [toVtt, 'text/vtt'],
}

export function downloadExport(segments: Segment[], format: ExportFormat, baseName: string, rules?: SubtitleRules, speakers?: Speaker[]) {
  const [build, mime] = builders[format]
  downloadBlob(new Blob([build(segments, rules, speakers)], { type: `${mime};charset=utf-8` }), `${stripExt(baseName)}.${format}`)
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
