import { useRef, useState } from 'react'

const ACCEPT = 'audio/*,video/*,.mp3,.m4a,.wav,.mp4,.mov,.webm,.ogg,.flac,.aac'

export function Dropzone({ onFile, disabled }: { onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const pick = (files: FileList | null) => {
    const f = files?.[0]
    if (f && !disabled) onFile(f)
  }

  return (
    <div
      className={`dropzone${over ? ' over' : ''}${disabled ? ' disabled' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        pick(e.dataTransfer.files)
      }}
    >
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => pick(e.target.files)} />
      <p className="dz-title">Drop audio or video here</p>
      <p className="dz-sub">or click to choose a file · mp3, m4a, wav, mp4, mov, webm</p>
      <p className="dz-privacy">Your file never leaves this device.</p>
    </div>
  )
}
