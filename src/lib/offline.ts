/** Register the offline service worker (production builds only). */
export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      // Hand over everything already loaded so the first visit is enough.
      const urls = performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => new URL(u).origin === location.origin)
      reg.active?.postMessage({ type: 'precache', urls })
    } catch (err) {
      console.warn('Offline mode unavailable:', err)
    }
  })
}
