import type { ReactNode } from 'react'

export interface ToastInput {
  title: string
  sub?: ReactNode
  kind?: 'ok' | 'error' | 'info'
  action?: { label: string; run: () => void }
  /** Milliseconds on screen; 0 keeps it until closed. */
  duration?: number
}
export interface ToastItem extends ToastInput {
  id: number
  leaving?: boolean
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<(list: ToastItem[]) => void>()
const emit = () => listeners.forEach((l) => l(items))

export function dismissToast(id: number) {
  items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t))
  emit()
  setTimeout(() => {
    items = items.filter((t) => t.id !== id)
    emit()
  }, 200)
}

/** Show a small notification in the corner. Returns its id. */
export function toast(t: ToastInput): number {
  const id = nextId++
  items = [...items.slice(-3), { ...t, id }]
  emit()
  const ms = t.duration ?? (t.kind === 'error' ? 8000 : 4500)
  if (ms) setTimeout(() => dismissToast(id), ms)
  return id
}


export function subscribeToasts(fn: (list: ToastItem[]) => void): () => void {
  listeners.add(fn)
  fn(items)
  return () => void listeners.delete(fn)
}
