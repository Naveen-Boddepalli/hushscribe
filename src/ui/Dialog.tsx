import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A modal on the native <dialog>: the browser traps focus, closes on Escape and
 * puts it above everything. Clicking the dimmed backdrop also closes it.
 */
export function Dialog({ onClose, label, className, children }: { onClose: () => void; label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    const prev = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => {
      d.close()
      prev?.focus?.()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`dialog${className ? ` ${className}` : ''}`}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {children}
    </dialog>
  )
}
