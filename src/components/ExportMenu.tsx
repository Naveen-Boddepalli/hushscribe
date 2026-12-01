import { Braces, Captions, ChevronDown, Download, FileText, FileType2, Hash, Palette } from 'lucide-react'
import type { ExportFormat } from '../lib/export'
import { Menu } from '../ui/Menu'

export type ExportKind = ExportFormat | 'ass'

const GROUPS: { label: string; items: { kind: ExportKind; title: string; sub: string; icon: typeof Download }[] }[] = [
  {
    label: 'Subtitles',
    items: [
      { kind: 'srt', title: 'SubRip', sub: 'For video players and YouTube', icon: Captions },
      { kind: 'vtt', title: 'WebVTT', sub: 'For the web, with speaker voices', icon: Captions },
      { kind: 'ass', title: 'Styled subtitles', sub: 'Premiere, Resolve, Aegisub, VLC', icon: Palette },
    ],
  },
  {
    label: 'Documents',
    items: [
      { kind: 'docx', title: 'Word document', sub: 'With timestamps and speakers', icon: FileType2 },
      { kind: 'md', title: 'Markdown', sub: 'With timestamps', icon: Hash },
      { kind: 'txt', title: 'Plain text', sub: 'Just the words', icon: FileText },
      { kind: 'json', title: 'JSON', sub: 'Everything, including word timings', icon: Braces },
    ],
  },
]

/** One "Export" button with every file format, grouped and described. */
export function ExportMenu({ disabled, onExport }: { disabled: boolean; onExport: (kind: ExportKind) => void }) {
  return (
    <Menu
      label="Export"
      disabled={disabled}
      trigger={
        <>
          <Download /> <span className="label">Export</span> <ChevronDown />
        </>
      }
    >
      {(close) =>
        GROUPS.map((g, gi) => (
          <div key={g.label} role="group" aria-label={g.label}>
            {gi > 0 && <hr />}
            <div className="menu-label">{g.label}</div>
            {g.items.map(({ kind, title, sub, icon: Icon }) => (
              <button
                key={kind}
                role="menuitem"
                onClick={() => {
                  close()
                  onExport(kind)
                }}
              >
                <Icon />
                <span className="mi-text">
                  {title}
                  <span className="mi-sub">{sub}</span>
                </span>
                <span className="mi-ext">.{kind}</span>
              </button>
            ))}
          </div>
        ))
      }
    </Menu>
  )
}

