import { memo, useEffect, useRef } from 'react'
import { formatClock } from '../lib/export'
import type { Segment } from '../lib/types'

interface Props {
  segments: Segment[]
  activeId: string | null
  follow: boolean
  onSeek: (seconds: number) => void
  onEdit: (id: string, text: string) => void
}

export function TranscriptEditor({ segments, activeId, follow, onSeek, onEdit }: Props) {
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    if (!follow || !activeId || !listRef.current) return
    // Don't yank the view away while someone is typing.
    if (listRef.current.contains(document.activeElement)) return
    listRef.current.querySelector(`[data-id="${activeId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeId, follow])

  return (
    <ol className="transcript" ref={listRef}>
      {segments.map((s) => (
        <Row key={s.id} segment={s} active={s.id === activeId} onSeek={onSeek} onEdit={onEdit} />
      ))}
    </ol>
  )
}

const Row = memo(function Row({
  segment,
  active,
  onSeek,
  onEdit,
}: {
  segment: Segment
  active: boolean
  onSeek: (s: number) => void
  onEdit: (id: string, text: string) => void
}) {
  return (
    <li className={active ? 'seg active' : 'seg'} data-id={segment.id}>
      <button className="ts" onClick={() => onSeek(segment.start)} title="Play from here">
        {formatClock(segment.start)}
      </button>
      <div
        className="text"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck
        onBlur={(e) => {
          const text = e.currentTarget.textContent ?? ''
          if (text !== segment.text) onEdit(segment.id, text)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            if (e.key === 'Escape') e.currentTarget.textContent = segment.text
            e.currentTarget.blur()
          }
        }}
      >
        {segment.text}
      </div>
    </li>
  )
})
