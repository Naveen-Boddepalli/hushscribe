import { wrapLines } from './rules'
import { zip } from './zip'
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
  // Unknown lengths (NaN, Infinity) show as 0:00 rather than "Infinity:NaN:NaN".
  const t = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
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

/** A paragraph for documents: a speaker turn, or a run of lines without a long pause. */
export interface Paragraph {
  start: number
  speaker: string
  text: string
}

/** Groups lines into readable paragraphs: new paragraph at a speaker change, a pause of 2 s+, or ~600 characters. */
export function paragraphs(segments: Segment[], speakers?: Speaker[]): Paragraph[] {
  const list = segments.filter((s) => s.text.trim().length > 0)
  const out: Paragraph[] = []
  list.forEach((s, i) => {
    const prev = list[i - 1]
    const cur = out[out.length - 1]
    const sameTurn = prev && s.speaker === prev.speaker
    if (cur && sameTurn && s.start - prev.end < 2 && cur.text.length < 600) cur.text += ` ${s.text.trim()}`
    else out.push({ start: s.start, speaker: nameOf(speakers, s.speaker), text: s.text.trim() })
  })
  return out
}

/** Markdown with a timestamp (and speaker, if any) at the start of each paragraph. */
export function toMarkdown(segments: Segment[], speakers: Speaker[] | undefined, title: string): string {
  const body = paragraphs(segments, speakers)
    .map((p) => `**[${formatClock(p.start)}]${p.speaker ? ` ${p.speaker}:` : ''}** ${p.text}`)
    .join('\n\n')
  return `# ${title}\n\n${body}\n`
}

export interface ExportMeta {
  name: string
  language?: string
  duration?: number
}

const ms = (t: number) => Math.round(t * 1000) / 1000

/** Everything, for scripts and other tools: times in seconds, words included. */
export function toJson(segments: Segment[], speakers: Speaker[] | undefined, meta: ExportMeta): string {
  const doc = {
    name: meta.name,
    language: meta.language,
    duration: meta.duration === undefined ? undefined : ms(meta.duration),
    speakers: speakers?.length ? speakers : undefined,
    segments: segments
      .filter((s) => s.text.trim().length > 0)
      .map((s) => ({
        start: ms(s.start),
        end: ms(s.end),
        text: s.text.trim(),
        speaker: s.speaker ? nameOf(speakers, s.speaker) || s.speaker : undefined,
        words: s.words?.map((w) => ({ text: w.text.trim(), start: ms(w.start), end: ms(w.end) })),
      })),
  }
  return JSON.stringify(doc, null, 2) + '\n'
}

const xml = (t: string) =>
  t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // Characters XML 1.0 can't hold.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const run = (text: string, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`

/** A Word document: title, then one paragraph per turn with a bold timestamp and speaker. */
export function toDocx(segments: Segment[], speakers: Speaker[] | undefined, title: string): Uint8Array<ArrayBuffer> {
  const paras = paragraphs(segments, speakers)
    .map((p) => {
      const head = `[${formatClock(p.start)}]${p.speaker ? ` ${p.speaker}:` : ''} `
      return `<w:p><w:pPr><w:spacing w:after="160"/></w:pPr>${run(head, '<w:b/><w:color w:val="555555"/>')}${run(p.text)}</w:p>`
    })
    .join('')
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:spacing w:after="240"/></w:pPr>${run(title, '<w:b/><w:sz w:val="36"/>')}</w:p>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return zip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    { name: 'word/document.xml', data: document },
  ])
}

export type ExportFormat = 'txt' | 'srt' | 'vtt' | 'md' | 'json' | 'docx'

const MIME: Record<ExportFormat, string> = {
  txt: 'text/plain;charset=utf-8',
  srt: 'application/x-subrip;charset=utf-8',
  vtt: 'text/vtt;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  json: 'application/json;charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export function buildExport(segments: Segment[], format: ExportFormat, meta: ExportMeta, rules?: SubtitleRules, speakers?: Speaker[]): string | Uint8Array<ArrayBuffer> {
  const title = stripExt(meta.name)
  switch (format) {
    case 'txt':
      return toTxt(segments, rules, speakers)
    case 'srt':
      return toSrt(segments, rules, speakers)
    case 'vtt':
      return toVtt(segments, rules, speakers)
    case 'md':
      return toMarkdown(segments, speakers, title)
    case 'json':
      return toJson(segments, speakers, meta)
    case 'docx':
      return toDocx(segments, speakers, title)
  }
}

const DESCRIPTION: Record<ExportFormat, string> = {
  txt: 'Plain text',
  srt: 'SubRip subtitles',
  vtt: 'WebVTT subtitles',
  md: 'Markdown',
  json: 'JSON',
  docx: 'Word document',
}

/** The file for an export: its contents, name and type (for the save dialog). */
export function exportFile(segments: Segment[], format: ExportFormat, meta: ExportMeta, rules?: SubtitleRules, speakers?: Speaker[]) {
  const data = buildExport(segments, format, meta, rules, speakers)
  return {
    blob: new Blob([data], { type: MIME[format] }),
    name: `${stripExt(meta.name)}.${format}`,
    kind: { description: DESCRIPTION[format], mime: MIME[format], ext: format },
  }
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
