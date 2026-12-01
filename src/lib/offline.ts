type Listener = (apply: (() => void) | null) => void
let pending: (() => void) | null = null
const listeners = new Set<Listener>()

/** Called with a function that switches to the new version, once one is ready. */
export function onUpdateReady(fn: Listener): () => void {
  listeners.add(fn)
  fn(pending)
  return () => listeners.delete(fn)
}

function announce(worker: ServiceWorker) {
  pending = () => worker.postMessage({ type: 'skip-waiting' })
  for (const fn of listeners) fn(pending)
}

/**
 * Register the offline service worker (production builds only). It stores the
 * whole app on the first visit; later releases install in the background and
 * the app offers a reload instead of swapping code under the user.
 */
export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  // The first install takes control without a reload; only reload for updates.
  const hadController = !!sw.controller
  let reloading = false
  sw.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return
    reloading = true
    location.reload()
  })
  window.addEventListener('load', async () => {
    try {
      const reg = await sw.register('/sw.js')
      if (reg.waiting && sw.controller) announce(reg.waiting)
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && sw.controller) announce(worker)
        })
      })
      // Long sessions: look for a new release every hour.
      setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000)
    } catch (err) {
      console.warn('Offline mode unavailable:', err)
    }
  })
}
