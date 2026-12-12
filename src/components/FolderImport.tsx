import { FolderOpen } from 'lucide-react'
import { useRef, useState } from 'react'
import { isMedia } from '../lib/launch'
import { toast } from '../ui/toast'

type Directory = { values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle> }
const picker = window as Window & { showDirectoryPicker?: () => Promise<Directory> }

/** Only the selected folder, never its subfolders. Wait for confirmation before storing recordings. */
export function FolderImport({ disabled, onFiles }: { disabled: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [reading, setReading] = useState(false)

  function review(entries: File[]) {
    const media = entries.filter(isMedia).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (!media.length) toast({ title: 'No audio or video files in this folder', sub: 'Subfolders are skipped.' })
    setFiles(media)
  }

  async function choose() {
    if (!picker.showDirectoryPicker) return input.current?.click()
    setReading(true)
    try {
      const dir = await picker.showDirectoryPicker()
      const entries: File[] = []
      for await (const handle of dir.values()) {
        if (handle.kind === 'file') entries.push(await handle.getFile())
      }
      review(entries)
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        toast({ kind: 'error', title: 'Could not read this folder', sub: 'Try browsing for individual files.' })
      }
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="live-start">
      <input hidden type="file" multiple ref={input} {...{ webkitdirectory: '' }} onChange={e => {
        review(Array.from(e.target.files ?? []).filter(f => f.webkitRelativePath.split('/').length === 2))
        e.target.value = ''
      }} />
      {files.length ? (
        <>
          <details className="small">
            <summary>{files.length} media file{files.length === 1 ? '' : 's'}</summary>
            <ul className="folder-files">{files.map(f => <li key={f.name}>{f.name}</li>)}</ul>
          </details>
          <button className="primary" disabled={disabled} onClick={() => onFiles(files)}>Transcribe folder</button>
          <button className="ghost" onClick={() => setFiles([])}>Cancel</button>
        </>
      ) : (
        <button disabled={disabled || reading} onClick={choose}><FolderOpen /> {reading ? 'Reading folder…' : 'Choose folder'}</button>
      )}
    </div>
  )
}
