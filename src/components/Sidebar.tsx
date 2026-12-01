import { AudioLines, Command, FileAudio, Film, Monitor, Moon, Plus, Search, ShieldCheck, Sun, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ProjectSummary } from '../lib/db'
import { formatClock } from '../lib/export'
import { MOD } from '../lib/keys'
import { useTheme, type ThemeChoice } from '../lib/theme'

interface Props {
  projects: ProjectSummary[]
  currentId?: string
  busy: boolean
  onNew: () => void
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onCommand: () => void
}

const THEMES: [ThemeChoice, typeof Sun, string][] = [
  ['system', Monitor, 'Match system'],
  ['light', Sun, 'Light'],
  ['dark', Moon, 'Dark'],
]

export function Logo() {
  return (
    <span className="logo" aria-hidden>
      {/* Same mark as public/favicon.svg, on the gradient tile. */}
      <svg viewBox="12 14 40 42" fill="#fff">
        <rect x="14" y="26" width="5" height="12" rx="2.5" />
        <rect x="23" y="18" width="5" height="28" rx="2.5" />
        <rect x="32" y="22" width="5" height="20" rx="2.5" />
        <rect x="41" y="28" width="5" height="8" rx="2.5" />
        <rect x="14" y="48" width="36" height="4" rx="2" opacity=".7" />
      </svg>
    </span>
  )
}

/** Brand, new-transcript button, the projects saved on this device, and the theme switch. */
export function Sidebar({ projects, currentId, busy, onNew, onOpen, onDelete, onCommand }: Props) {
  const [query, setQuery] = useState('')
  const [theme, setTheme] = useTheme()
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects
  }, [projects, query])

  return (
    <aside className="sidebar">
      <h1 className="brand">
        <Logo />
        Hushscribe
        <span className="tag">
          <ShieldCheck /> Private
        </span>
      </h1>
      <button className="new primary" onClick={() => !busy && onNew()} disabled={busy}>
        <Plus /> New transcript
      </button>
      <button className="cmdk-trigger" onClick={onCommand} aria-keyshortcuts="Meta+K Control+K">
        <Command /> Search and commands <kbd>{MOD} K</kbd>
      </button>

      <h2 className="side-h">
        On this device {projects.length > 0 && <span className="badge">{projects.length}</span>}
      </h2>
      {projects.length > 6 && (
        <label className="side-search">
          <Search />
          <input type="search" placeholder="Search transcripts" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search transcripts" />
        </label>
      )}
      {projects.length === 0 ? (
        <div className="side-empty">
          <FileAudio />
          Your transcripts will appear here. They stay on this device.
        </div>
      ) : (
        <ul className="projects">
          {shown.map((p, i) => {
            const Icon = p.mediaType?.startsWith('video') ? Film : AudioLines
            return (
              <li key={p.id} className={p.id === currentId ? 'current' : ''} style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                <button className="p-open" onClick={() => onOpen(p.id)} disabled={busy} aria-current={p.id === currentId || undefined}>
                  <span className="p-icon">
                    <Icon />
                  </span>
                  <span className="p-text">
                    <span className="p-name">{p.name}</span>
                    <span className="p-meta">
                      {p.duration ? formatClock(p.duration) : '—'} · {ago(p.updatedAt)}
                      {!p.complete && (
                        <>
                          {' '}
                          · <i className="dot" title="Unfinished" /> unfinished
                        </>
                      )}
                    </span>
                  </span>
                </button>
                <button className="p-del ghost icon sm danger" onClick={() => onDelete(p.id)} title="Delete" aria-label={`Delete ${p.name}`}>
                  <Trash2 />
                </button>
              </li>
            )
          })}
          {shown.length === 0 && <li className="side-empty">No matches.</li>}
        </ul>
      )}

      <div className="foot">
        <div className="segmented" role="group" aria-label="Theme">
          {THEMES.map(([value, Icon, label]) => (
            <button key={value} aria-pressed={theme === value} onClick={() => setTheme(value)} title={label} aria-label={label}>
              <Icon />
            </button>
          ))}
        </div>
        <p className="foot-note">
          <ShieldCheck /> No upload · No account · Works offline
        </p>
      </div>
    </aside>
  )
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' })

/** "5 min ago", "yesterday", "3 days ago". */
function ago(ms: number): string {
  const s = (ms - Date.now()) / 1000
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [3600, 'minute'],
    [86400, 'hour'],
    [604800, 'day'],
    [2629800, 'week'],
    [31557600, 'month'],
  ]
  if (Math.abs(s) < 45) return 'just now'
  let div = 1
  for (const [limit, unit] of steps) {
    if (Math.abs(s) < limit) return rtf.format(Math.round(s / div), unit)
    div = limit
  }
  return rtf.format(Math.round(s / 31557600), 'year')
}
