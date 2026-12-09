import { AudioLines, Braces, Captions, ChevronDown, Download, FileText, FileType2, Film, Hash, Palette } from 'lucide-react'
import type { RenderMode } from '../lib/burn'
import { formatClock } from '../lib/export'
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

interface Props {
  disabled: boolean
  onExport: (kind: ExportKind) => void
  /** When parts are cut: how many, how long, and whether exports leave them out. */
  edited?: { count: number; seconds: number; match: boolean; onMatch: (on: boolean) => void; isVideo: boolean; onMedia: (mode: RenderMode) => void }
}

/** One "Export" button with every file format, grouped and described. */
export function ExportMenu({ disabled, onExport, edited }: Props) {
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
      {(close) => (
        <>
          {edited && (
            <>
              <label className="menu-check">
                <input type="checkbox" checked={edited.match} onChange={(e) => edited.onMatch(e.target.checked)} />
                <span className="mi-text">
                  Leave out the cut parts
                  <span className="mi-sub">
                    {edited.count} cut{edited.count === 1 ? '' : 's'}, {edited.seconds < 59.95 ? `${edited.seconds.toFixed(1)} s` : formatClock(edited.seconds)} shorter. Subtitles and documents follow the edited version
                  </span>
                </span>
              </label>
              <div role="group" aria-label="Edited media">
                <hr />
                <div className="menu-label">Edited media</div>
                {edited.isVideo && (
                  <button role="menuitem" onClick={() => (close(), edited.onMedia('video'))}>
                    <Film />
                    <span className="mi-text">
                      Video without captions
                      <span className="mi-sub">The cut parts left out</span>
                    </span>
                    <span className="mi-ext">.mp4</span>
                  </button>
                )}
                <button role="menuitem" onClick={() => (close(), edited.onMedia('audio'))}>
                  <AudioLines />
                  <span className="mi-text">
                    Audio
                    <span className="mi-sub">The cut parts left out</span>
                  </span>
                  <span className="mi-ext">.m4a</span>
                </button>
              </div>
              <hr />
            </>
          )}
          {GROUPS.map((g, gi) => (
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
          ))}
        </>
      )}
    </Menu>
  )
}

