// Offline support. The build fills in VERSION and PRECACHE (see site/plugin.ts),
// so every release gets a fresh cache holding the whole app. Model files are
// cached by Transformers.js itself ("transformers-cache"), so cross-origin
// requests pass straight through.
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const PREFIX = 'hushscribe-shell-'
const CACHE = PREFIX + VERSION
const SHELL = '/app/'

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
})

async function precache() {
  const cache = await caches.open(CACHE)
  const older = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE)
  await Promise.all(
    PRECACHE.map(async (url) => {
      if (await cache.match(url)) return
      // Hashed files never change: take them from the previous release instead of downloading again.
      if (url.startsWith('/assets/')) {
        for (const k of older) {
          const hit = await (await caches.open(k)).match(url)
          if (hit) return cache.put(url, hit)
        }
      }
      const res = await fetch(url, { cache: 'no-cache' })
      if (!res.ok) throw new Error(`${url}: ${res.status}`)
      await cache.put(url, res)
    }),
  )
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// The page asks the new version to take over when the user clicks Reload.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting()
})

/** '/app', '/app/index.html' → '/app/'; '/x/index.html' → '/x/'. */
function pageKey(url) {
  let path = url.pathname.replace(/index\.html$/, '')
  if (!path.endsWith('/') && !path.includes('.')) path += '/'
  return path
}

async function page(req, url) {
  const key = pageKey(url)
  const cache = await caches.open(CACHE)
  // The app comes from the cache so it always matches its cached files; a new
  // release installs in the background and the app offers a reload.
  if (key === SHELL) return (await cache.match(SHELL)) ?? fetch(req)
  // Site pages: network first so edits show up, cached copy when offline.
  try {
    const res = await fetch(req)
    if (res.ok) await cache.put(key, res.clone())
    return res
  } catch (err) {
    const hit = (await cache.match(key)) ?? (await cache.match('/'))
    if (hit) return hit
    throw err
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    event.respondWith(page(req, url))
    return
  }
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ??
        fetch(req).then(async (res) => {
          if (res.status === 200 && res.type === 'basic') await (await caches.open(CACHE)).put(req, res.clone())
          return res
        }),
    ),
  )
})
