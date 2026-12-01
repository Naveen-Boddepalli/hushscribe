import { useEffect, useState } from 'react'
import { onUpdateReady } from '../lib/offline'

/** "New version ready" toast, shown when a new release has installed in the background. */
export function UpdateBanner() {
  const [apply, setApply] = useState<(() => void) | null>(null)
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => onUpdateReady((fn) => setApply(() => fn)), [])
  if (!apply || dismissed) return null
  return (
    <div className="update-banner" role="status">
      <span>A new version of Hushscribe is ready.</span>
      <button className="primary" onClick={apply}>
        Reload
      </button>
      <button onClick={() => setDismissed(true)}>Later</button>
    </div>
  )
}
