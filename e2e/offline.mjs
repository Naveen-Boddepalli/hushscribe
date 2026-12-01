// Offline and privacy check, run against the production build in Google Chrome.
//
// 1. Online: open /app/, let the service worker store the app, transcribe a clip
//    (the speech model downloads and is cached on first run).
// 2. Offline: stop the web server, cut the network, reload, transcribe again.
//    Passes only if the transcript comes back and nothing tried to reach the
//    network: every request is answered by the service worker's cache.
//
// Usage: npm run test:e2e   (HEADED=1 to watch; BROWSER=firefox or webkit to run
// in Playwright's Firefox or WebKit instead of Google Chrome). The browser profile
// lives in e2e/.profile (e2e/.profile-<browser> for the others) so the ~200 MB
// model downloads once, not on every run.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const BROWSER = process.env.BROWSER || 'chrome'
const engines = { chrome: chromium, firefox, webkit }
if (!engines[BROWSER]) throw new Error(`BROWSER must be one of ${Object.keys(engines).join(', ')}`)
const profile = fileURLToPath(new URL(BROWSER === 'chrome' ? './.profile' : `./.profile-${BROWSER}`, import.meta.url))
const clip = fileURLToPath(new URL('./fixtures/offline-check.wav', import.meta.url))
const PORT = 4179
const BASE = `http://localhost:${PORT}`
const EXPECT = /network/i
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)

async function transcribe(page) {
  // Start screen: either already showing, or reachable with "New transcript".
  const fresh = page.locator('button.new')
  if (await fresh.isEnabled().catch(() => false)) await fresh.click()
  await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })
  await page.setInputFiles('.dropzone input[type=file]', clip)
  const outcome = await Promise.race([
    page.locator('.status.ok').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'ok'),
    page.locator('.status.error').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'error'),
  ])
  if (outcome === 'error') throw new Error(`Transcription failed: ${await page.locator('.status.error').innerText()}`)
  const text = (await page.locator('.seg [contenteditable]').allTextContents()).join(' ').trim()
  const stats = await page.locator('.status.ok .small').innerText().catch(() => '')
  return { text, stats }
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
log(`browser: ${BROWSER}`)
const context = await engines[BROWSER].launchPersistentContext(profile, {
  ...(BROWSER === 'chrome' ? { channel: 'chrome' } : {}),
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 860 },
})
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))

  // Start clean: drop any service worker and app cache left by an older build,
  // but keep the downloaded models.
  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-shell-')) await caches.delete(k)
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.removeItem('hushscribe.vocabulary')
  })

  // ── Online ──────────────────────────────────────────────────────────────
  log('online: opening the app')
  await page.goto(`${BASE}/app/`)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 120_000 })
  const cached = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('hushscribe-shell-'))
    return key ? (await (await caches.open(key)).keys()).length : 0
  })
  log(`service worker active, ${cached} files stored`)
  assert.ok(cached > 20, 'the service worker should store the app')

  log('online: transcribing (downloads the model on the first run)')
  const first = await transcribe(page)
  log(`online transcript: "${first.text}"`, first.stats && `(${first.stats})`)
  assert.match(first.text, EXPECT)

  // ── Offline ─────────────────────────────────────────────────────────────
  await server.close()
  await context.setOffline(true)
  const requests = []
  context.on('request', (r) => requests.push(r))
  const refused = []
  context.on('requestfailed', (r) => refused.push(`${r.url()} (${r.failure()?.errorText})`))

  log('offline: server stopped, network off, reloading')
  await page.reload()
  const second = await transcribe(page)
  log(`offline transcript: "${second.text}"`, second.stats && `(${second.stats})`)
  assert.match(second.text, EXPECT)

  // Privacy: nothing went past the service worker. data:/blob: never touch the network.
  // Playwright reports service-worker responses only in Chromium. Elsewhere the server
  // is stopped and the network is off, so a request the worker didn't answer fails
  // and shows up in `refused`.
  const network = []
  if (BROWSER === 'chrome') {
    for (const r of requests) {
      const url = r.url()
      if (url.startsWith('data:') || url.startsWith('blob:')) continue
      const res = await r.response().catch(() => null)
      if (!res?.fromServiceWorker()) network.push(url)
    }
  }
  log(`offline: ${requests.length} requests, all answered on the device`)
  assert.deepEqual(refused, [], 'no request should fail while offline')
  assert.deepEqual(network, [], 'every request should be served by the service worker')
  console.log('\nPASS: works offline, and no request left the device after the first visit.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
