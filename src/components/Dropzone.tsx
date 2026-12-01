import { Lock, UploadCloud } from 'lucide-react'
import { useRef, useState } from 'react'

const ACCEPT = 'audio/*,video/*,.mp3,.m4a,.wav,.mp4,.mov,.webm,.ogg,.flac,.aac'
const TYPES = ['MP3', 'M4A', 'WAV', 'MP4', 'MOV', 'WEBM', 'FLAC']

export function Dropzone({ onFile, disabled }: { onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [dropped, setDropped] = useState(false)
  // dragenter/leave fire for every child; count them so the glow doesn't flicker.
  const depth = useRef(0)

  const pick = (files: FileList | null) => {
    const f = files?.[0]
    if (!f || disabled) return
    setDropped(true)
    onFile(f)
  }

  return (
    <div
      className={`dropzone${over ? ' over' : ''}${disabled ? ' disabled' : ''}${dropped ? ' dropped' : ''}`}
      role="button"
      tabIndex={0}
      aria-disabled={disabled || undefined}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onAnimationEnd={() => setDropped(false)}
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current++
        setOver(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        depth.current = 0
        setOver(false)
        pick(e.dataTransfer.files)
      }}
    >
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => pick(e.target.files)} />
      <span className="dz-icon">
        <UploadCloud />
      </span>
      <p className="dz-title">{over ? 'Drop it to start' : 'Drop audio or video here'}</p>
      <p className="dz-sub">
        or <u>browse your files</u> · any length, no limits
      </p>
      <div className="dz-types" aria-hidden>
        {TYPES.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <p className="dz-privacy">
        <Lock /> Your file never leaves this device
      </p>
    </div>
  )
}
