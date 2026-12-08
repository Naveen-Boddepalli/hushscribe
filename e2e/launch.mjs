// "Open with" and share-sheet check, run against the production build in Google Chrome.
//
// 1. Share: submit the clip to /app/share-target the way the system share sheet
//    does (a multipart POST). The service worker parks it on the device and the
//    app opens it as a new transcript.
// 2. Open with: reload with a stand-in for window.launchQueue (Chrome only fills
//    the real one when the OS launches an installed app) and check the app opens
//    the launched file.
// Both must transcribe the clip, which shows the file arrived intact.
//
// Usage: npm run test:launch   (HEADED=1 to watch). Shares e2e/.profile with the
// offline test, so the speech model downloads once.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = readFileSync(new URL('./fixtures/offline-check.wav', import.meta.url)).toString('base64')
const PORT = 4180
const BASE = `http://localhost:${PORT}`
const EXPECT = /network/i
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)

/** Wait for the open project to be `name`, transcribe, and return its text. */
async function transcriptOf(page, name) {
  await page.locator('.p-title', { hasText: name }).waitFor({ timeout: 60_000 })
  const outcome = await Promise.race([
    page.locator('.status.ok').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'ok'),
    page.locator('.status.error').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'error'),
  ])
  if (outcome === 'error') throw new Error(`Transcription failed: ${await page.locator('.status.error').innerText()}`)
  return (await page.locator('.seg [contenteditable]').allTextContents()).join(' ').trim()
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 860 },
})
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))

  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.removeItem('hushscribe.vocabulary')
  })

  log('checking the manifest')
  const manifest = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json()
  assert.equal(manifest.share_target?.action, '/app/share-target')
  assert.equal(manifest.share_target?.params?.files?.[0]?.name, 'media')
  assert.ok(manifest.file_handlers?.[0]?.accept?.['audio/wav'], 'file_handlers should accept WAV')

  await page.goto(`${BASE}/app/`)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 120_000 })

  // ── Share sheet ─────────────────────────────────────────────────────────
  log('share: posting the clip to the share target')
  await page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const form = Object.assign(document.createElement('form'), { method: 'POST', action: '/app/share-target', enctype: 'multipart/form-data' })
    const input = Object.assign(document.createElement('input'), { type: 'file', name: 'media' })
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'shared clip.wav', { type: 'audio/wav' }))
    input.files = dt.files
    form.append(input)
    document.body.append(form)
    form.submit()
  }, clip)
  const shared = await transcriptOf(page, 'shared clip.wav')
  log(`share transcript: "${shared}"`)
  assert.match(shared, EXPECT)
  assert.equal(new URL(page.url()).search, '', '?shared should be removed from the address')
  const leftover = await page.evaluate(async () => (await (await caches.open('hushscribe-share')).keys()).length)
  assert.equal(leftover, 0, 'the shared file should be removed from the cache once opened')

  // ── Open with ───────────────────────────────────────────────────────────
  log('open with: reloading with a launched file')
  await page.addInitScript((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const handle = { kind: 'file', name: 'opened clip.wav', getFile: async () => new File([bytes], 'opened clip.wav', { type: 'audio/wav' }) }
    // Chrome defines launchQueue as a read-only getter, so replace the property itself.
    Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer: (consume) => consume({ files: [handle] }) } })
  }, clip)
  await page.reload()
  const opened = await transcriptOf(page, 'opened clip.wav')
  log(`open-with transcript: "${opened}"`)
  assert.match(opened, EXPECT)

  console.log('\nPASS: shared and launched files open as new transcripts.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
