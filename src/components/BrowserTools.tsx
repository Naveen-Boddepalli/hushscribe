import { Plug } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { browserContext, registerTools, type Request } from '../lib/webmcp'
import { Dialog } from '../ui/Dialog'
import { toast } from '../ui/toast'

interface Props {
  title: string
  onRequest: (request: Request) => string
}

interface Pending {
  request: Request
  finish: (approved: boolean) => void
}

function description(request: Request) {
  switch (request.kind) {
    case 'resume': return 'Resume transcription? This may download a speech model.'
    case 'export': return `Save ${request.format.toUpperCase()} subtitles on this device using your current export settings?`
    case 'rename': return `Rename speaker ${request.speaker} to “${request.name}”?`
  }
}

/** Mount once per project. Permissions never persist to another project or page load. */
export function BrowserTools({ title, onRequest }: Props) {
  const context = browserContext()
  const session = useRef<AbortController | null>(null)
  const pending = useRef<Pending | null>(null)
  const [prompt, setPrompt] = useState<Pending | null>(null)
  const [state, setState] = useState<'off' | 'connecting' | 'on'>('off')
  const run = useRef(onRequest)
  useLayoutEffect(() => { run.current = onRequest })
  useLayoutEffect(() => () => session.current?.abort(), [])

  if (!context) return null

  function review(request: Request, signal: AbortSignal): Promise<string> {
    if (pending.current || document.querySelector('dialog[open]')) return Promise.resolve('Another dialog is open.')
    return new Promise(resolve => {
      const cancel = () => finish(false)
      function finish(approved: boolean) {
        if (pending.current?.finish !== finish) return
        signal.removeEventListener('abort', cancel)
        pending.current = null
        setPrompt(null)
        resolve(approved && !signal.aborted ? run.current(request) : 'Cancelled.')
      }
      signal.addEventListener('abort', cancel, { once: true })
      pending.current = { request, finish }
      setPrompt(pending.current)
    })
  }

  async function toggle() {
    if (session.current) {
      session.current.abort()
      session.current = null
      setState('off')
      return
    }
    const controller = new AbortController()
    session.current = controller
    setState('connecting')
    try {
      await registerTools(context!, controller, review)
      if (!controller.signal.aborted) setState('on')
    } catch {
      if (session.current !== controller) return
      session.current = null
      setState('off')
      toast({ kind: 'error', title: 'Could not enable browser tools' })
    }
  }

  return (
    <>
      <button onClick={toggle} aria-pressed={state !== 'off'} title="WebMCP for this project only. You approve each action.">
        <Plug /> {state === 'off' ? 'Enable browser tools' : state === 'connecting' ? 'Cancel setup' : 'Disable browser tools'}
      </button>
      {prompt && (
        <Dialog label="Browser tool request" className="sheet translate" onClose={() => prompt.finish(false)}>
          <div className="sheet-h"><h2><Plug /> Browser tool request</h2></div>
          <div className="translate-body">
            <strong><bdi>{title}</bdi></strong>
            <p>{description(prompt.request)}</p>
            <p className="hint">The tool receives a status message only. Audio and transcript text stay here.</p>
          </div>
          <div className="translate-actions">
            <button onClick={() => prompt.finish(false)}>Decline</button>
            <button className="primary" onClick={() => prompt.finish(true)}>Allow once</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
