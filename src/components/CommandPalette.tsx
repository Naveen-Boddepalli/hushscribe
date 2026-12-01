import { CornerDownLeft, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { Dialog } from '../ui/Dialog'

export interface Command {
  id: string
  group: string
  label: string
  /** Extra words that should find this command. */
  keywords?: string
  icon?: ComponentType
  /** Shortcut shown on the right, e.g. "⌘Z". */
  keys?: string
  run: () => void
}

const RECENT_KEY = 'hushscribe.recentCommands'
const loadRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** How well `q` matches `text`: a substring beats letters in order; -1 means no match. */
function score(q: string, text: string): number {
  const t = text.toLowerCase()
  const i = t.indexOf(q)
  if (i >= 0) return 200 - i + (i === 0 || t[i - 1] === ' ' ? 40 : 0) - t.length / 50
  let from = 0
  let gaps = 0
  for (const ch of q) {
    const j = t.indexOf(ch, from)
    if (j < 0) return -1
    gaps += j - from
    from = j + 1
  }
  return 100 - gaps
}

function Label({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q) : -1
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

/** ⌘K: search every action and project, run it with Enter. */
export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const q = query.trim().toLowerCase()

  const items = useMemo(() => {
    if (!q) {
      const byId = new Map(commands.map((c) => [c.id, c]))
      const recent = loadRecent()
        .map((id) => byId.get(id))
        .filter((c): c is Command => !!c)
        .map((c) => ({ ...c, group: 'Recent' }))
      const seen = new Set(recent.map((c) => c.id))
      return [...recent, ...commands.filter((c) => !seen.has(c.id))]
    }
    return commands
      .map((c) => ({ c, s: Math.max(score(q, c.label), score(q, `${c.group} ${c.keywords ?? ''}`) - 60) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c)
  }, [commands, q])

  // Keep the highlighted row in view while moving with the arrow keys.
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (c: Command | undefined) => {
    if (!c) return
    localStorage.setItem(RECENT_KEY, JSON.stringify([c.id, ...loadRecent().filter((id) => id !== c.id)].slice(0, 4)))
    onClose()
    // After the dialog has closed and handed focus back, so the action can take focus itself.
    requestAnimationFrame(() => c.run())
  }

  return (
    <Dialog onClose={onClose} label="Command palette" className="palette">
      <div className="pal-search">
        <Search />
        <input
          autoFocus
          placeholder="Type a command or search projects…"
          value={query}
          role="combobox"
          aria-expanded="true"
          aria-controls="pal-list"
          aria-activedescendant={items[active] ? `pal-${items[active].id}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const n = items.length
              if (n) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + n) % n)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(items[active])
            }
          }}
        />
        <kbd>esc</kbd>
      </div>
      <div className="pal-list" id="pal-list" role="listbox" aria-label="Commands" ref={listRef}>
        {items.length === 0 && <p className="pal-empty">No commands match “{query}”.</p>}
        {items.map((c, i) => {
          // A heading where the group changes; search results get one "Results" heading, sorted by relevance.
          const heading = q ? (i === 0 ? 'Results' : null) : i === 0 || items[i - 1].group !== c.group ? c.group : null
          const Icon = c.icon
          return (
            <div key={`${c.group}-${c.id}`}>
              {heading && <div className="pal-group">{heading}</div>}
              <div
                id={`pal-${c.id}`}
                role="option"
                aria-selected={i === active}
                data-index={i}
                className="pal-item"
                onPointerMove={() => i !== active && setActive(i)}
                onClick={() => run(c)}
              >
                <span className="pal-icon">{Icon && <Icon />}</span>
                <span className="pal-label">
                  <Label text={c.label} q={q} />
                  {q && <span className="pal-in"> · {c.group}</span>}
                </span>
                {c.keys && <kbd>{c.keys}</kbd>}
                {i === active && <CornerDownLeft className="pal-enter" />}
              </div>
            </div>
          )
        })}
      </div>
      <div className="pal-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>↵</kbd> run
        </span>
        <span>
          <kbd>?</kbd> all shortcuts
        </span>
      </div>
    </Dialog>
  )
}
