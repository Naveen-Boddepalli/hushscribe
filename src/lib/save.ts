// Saving exports. Where the browser has the File System Access API (Chrome,
// Edge, Opera on desktop) a save dialog writes the file straight to the folder
// the user picks, and remembers it for next time. Everywhere else the file is
// downloaded as before. Either way it's written on this device only.

import { downloadBlob } from './export'

export interface FileKind {
  /** Shown in the dialog's file type list, e.g. "SubRip subtitles". */
  description: string
  mime: string
  ext: string
}

interface PickerOptions {
  id?: string
  suggestedName?: string
  startIn?: string
  types?: { description: string; accept: Record<string, string[]> }[]
}
type SavePicker = (options?: PickerOptions) => Promise<FileSystemFileHandle>

/** Where an export goes: a file the user picked, or the browser's downloads. */
export type Destination = { handle: FileSystemFileHandle } | { download: string }

export interface Saved {
  /** The file's name as saved (the user may rename it in the dialog). */
  saved: string
  where: 'file' | 'download'
}
export type SaveOutcome = Saved | { cancelled: true }

function picker(): SavePicker | undefined {
  const g = globalThis as typeof globalThis & { showSaveFilePicker?: SavePicker }
  // Cross-origin frames can't open the picker; fall back to a download there.
  if (typeof g.showSaveFilePicker !== 'function' || (typeof window !== 'undefined' && window.self !== window.top)) return undefined
  return g.showSaveFilePicker.bind(g)
}

export const canChooseFolder = () => !!picker()

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError'

/**
 * Ask where to save `name`. Call it straight from a click or key press: the
 * browser only opens the dialog during a user gesture. Returns null if the user
 * closes the dialog.
 */
export async function chooseDestination(name: string, kind: FileKind): Promise<Destination | null> {
  const pick = picker()
  if (!pick) return { download: name }
  try {
    const handle = await pick({
      // One remembered folder for every export.
      id: 'hushscribe-export',
      startIn: 'downloads',
      suggestedName: name,
      types: [{ description: kind.description, accept: { [kind.mime.split(';')[0]]: [`.${kind.ext}`] } }],
    })
    return { handle }
  } catch (err) {
    if (isAbort(err)) return null
    // A SecurityError (no gesture) or anything else: still get the file out.
    console.warn('Save dialog unavailable, downloading instead:', err)
    return { download: name }
  }
}

/** Write `blob` to a destination from `chooseDestination`. */
export async function writeTo(dest: Destination, blob: Blob): Promise<Saved> {
  if ('download' in dest) {
    downloadBlob(blob, dest.download)
    return { saved: dest.download, where: 'download' }
  }
  const out = await dest.handle.createWritable()
  try {
    await out.write(blob)
    await out.close()
  } catch (err) {
    await out.abort().catch(() => {})
    throw err
  }
  return { saved: dest.handle.name, where: 'file' }
}

/** Remove a file that was picked but never written, e.g. after a cancelled video export. */
export async function discard(dest: Destination) {
  if (!('handle' in dest)) return
  const h = dest.handle as FileSystemFileHandle & { remove?: () => Promise<void> }
  await h.remove?.().catch(() => {})
}

/** Pick a destination and write a ready-made file in one step. */
export async function saveBlob(blob: Blob, name: string, kind: FileKind): Promise<SaveOutcome> {
  const dest = await chooseDestination(name, kind)
  return dest ? writeTo(dest, blob) : { cancelled: true }
}
