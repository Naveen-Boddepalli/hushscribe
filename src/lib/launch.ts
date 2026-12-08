// Files that arrive from outside the page: "Open with Hushscribe" in the file
// manager (file_handlers + launchQueue) and the system share sheet
// (share_target, parked in a cache by the service worker). Both stay on the device.

const SHARE_CACHE = 'hushscribe-share'
const SHARE_KEY = '/app/shared-file'
const MEDIA_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|mp4|m4v|mov|webm|mkv)$/i

export type Arrival = { file: File } | { error: string }
type Listener = (a: Arrival) => void

interface LaunchParams {
  files: readonly FileSystemHandle[]
}
interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void
}

let pending: Arrival[] = []
let listener: Listener | null = null
let watching = false

function deliver(a: Arrival) {
  if (listener) listener(a)
  else pending.push(a)
}

export const isMedia = (f: File) => /^(audio|video)\//.test(f.type) || MEDIA_EXT.test(f.name)

function accept(file: File) {
  deliver(isMedia(file) ? { file } : { error: `${file.name} isn't an audio or video file` })
}

/** The file the service worker parked for us, if any; removed once read. */
export async function takeSharedFile(): Promise<File | null> {
  if (!('caches' in window)) return null
  const cache = await caches.open(SHARE_CACHE)
  const res = await cache.match(SHARE_KEY)
  if (!res) return null
  await cache.delete(SHARE_KEY)
  const blob = await res.blob()
  const name = decodeURIComponent(res.headers.get('X-File-Name') ?? 'Shared recording')
  return new File([blob], name, { type: blob.type || res.headers.get('Content-Type') || '' })
}

/** Start listening for launched and shared files. Call once, before React renders. */
export function watchLaunches() {
  if (watching) return
  watching = true

  const queue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue
  queue?.setConsumer(async ({ files }) => {
    const handle = files.find((h): h is FileSystemFileHandle => h.kind === 'file')
    if (!handle) return
    try {
      accept(await handle.getFile())
    } catch (err) {
      deliver({ error: err instanceof Error ? err.message : String(err) })
    }
  })

  const url = new URL(location.href)
  const shared = url.searchParams.get('shared')
  if (shared === null) return
  // Drop ?shared so a reload doesn't look for the file again.
  url.searchParams.delete('shared')
  history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  if (shared === 'failed') return deliver({ error: "The shared file couldn't be received" })
  void takeSharedFile()
    .then((file) => (file ? accept(file) : deliver({ error: 'The shared file was not found. Try sharing it again.' })))
    .catch((err) => deliver({ error: err instanceof Error ? err.message : String(err) }))
}

/** Receive launched and shared files, including any that arrived before this was called. */
export function onLaunch(fn: Listener): () => void {
  listener = fn
  const queued = pending
  pending = []
  queued.forEach(fn)
  return () => {
    if (listener === fn) listener = null
  }
}
