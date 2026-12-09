// Translation check, run against the production build in Google Chrome.
//
// Transcribes the English fixture clip, then:
// 1. Opus-MT: with the browser's Translator API hidden, translates into Spanish
//    with the real model (downloads ~115 MB once) and checks the new transcript.
// 2. A pair neither engine can do is offered but can't be started.
// 3. Browser translator: with a stand-in Translator API, checks the language
//    pack download is shown and every line comes back in a new transcript.
//
// Usage: npm run test:translate   (HEADED=1 to watch). Shares e2e/.profile with
// the other tests, so models download once.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = fileURLToPath(new URL('./fixtures/offline-check.wav', import.meta.url))
const PORT = 4183
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)
const lines = async (page) => (await page.locator('.seg [contenteditable]').allTextContents()).map((t) => t.trim())

async function openTranslate(page, to) {
  await page.getByRole('button', { name: 'Translate…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Translate' })
  await dialog.locator('select').selectOption(to)
  return dialog
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: !process.env.HEADED, viewport: { width: 1280, height: 860 } })
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.addInitScript(() => {
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.setItem('hushscribe.language', 'en')
    localStorage.removeItem('hushscribe.translateTo')
    // The test chooses the engine: hide the real Translator API unless a stand-in is set.
    const fake = sessionStorage.getItem('fakeTranslator')
    if (!fake) {
      Object.defineProperty(globalThis, 'Translator', { configurable: true, value: undefined })
      return
    }
    const progressEvent = (loaded) => Object.assign(new Event('downloadprogress'), { loaded })
    Object.defineProperty(globalThis, 'Translator', {
      configurable: true,
      value: {
        availability: async ({ targetLanguage }) => (['ja', 'fr'].includes(targetLanguage) ? 'downloadable' : 'unavailable'),
        create: async ({ targetLanguage, monitor, signal }) => {
          // French stands in for a pack the browser never starts downloading.
          if (targetLanguage === 'fr')
            return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
          const target = new EventTarget()
          monitor?.(target)
          for (const f of [0.25, 0.5, 1]) {
            await new Promise((r) => setTimeout(r, 150))
            target.dispatchEvent(progressEvent(f))
          }
          window.__fakeCreated = navigator.userActivation?.isActive ?? 'unknown'
          return { translate: async (t) => `【${t}】`, destroy: () => {} }
        },
      },
    })
  })

  // For the log only: what this Chrome's own Translator API says (the test hides it below).
  const probe = await context.newPage()
  await probe.goto(`${BASE}/robots.txt`)
  const real = await probe.evaluate(async () =>
    typeof Translator === 'undefined' ? 'not present' : await Translator.availability({ sourceLanguage: 'en', targetLanguage: 'es' }).catch((e) => String(e)),
  )
  await probe.close()
  log(`(this Chrome's own Translator API, en → es: ${real})`)

  // Start from this build: drop a service worker and app cache left by an older one (models stay).
  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
  })

  await page.goto(`${BASE}/app/`)
  const fresh = page.locator('button.new')
  if (await fresh.isEnabled().catch(() => false)) await fresh.click()
  await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })
  await page.setInputFiles('.dropzone input[type=file]', clip)
  await page.locator('.status.ok').waitFor({ timeout: MODEL_TIMEOUT })
  const original = await lines(page)
  const originalTimes = await page.locator('.seg .ts').allTextContents()
  const originalTitle = await page.locator('.p-title').innerText()
  log(`transcript: ${JSON.stringify(original)}`)

  // ── 1. Opus-MT ──────────────────────────────────────────────────────────
  log('opus-mt: English → Spanish')
  let dialog = await openTranslate(page, 'es')
  await dialog.getByText(/Downloads a translation model once/).waitFor()
  await dialog.getByRole('button', { name: 'Translate into Spanish' }).click()
  await page.locator('.p-title', { hasText: '(Spanish)' }).waitFor({ timeout: MODEL_TIMEOUT })
  const spanish = await lines(page)
  log(`spanish: ${JSON.stringify(spanish)}`)
  assert.equal(spanish.length, original.length, 'every line should be translated')
  assert.notDeepEqual(spanish, original)
  assert.match(spanish.join(' '), /\b(red|conexión|ordenador|computadora|nada|graba)\b/i)
  assert.equal(await page.getByRole('button', { name: 'Make an English version' }).count(), 0, "a translation shouldn't offer Whisper's English version")
  assert.deepEqual(await page.locator('.seg .ts').allTextContents(), originalTimes, 'line timings should be kept')

  // ── 2. A pair nothing here can do ───────────────────────────────────────
  log('none: Spanish → Japanese without a browser translator')
  dialog = await openTranslate(page, 'ja')
  await dialog.getByText(/can't translate Spanish into Japanese/).waitFor()
  assert.ok(await dialog.getByRole('button', { name: 'Translate into Japanese' }).isDisabled())
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  // ── 3. Browser translator (stand-in) ────────────────────────────────────
  log('browser: English → Japanese with a stand-in Translator API')
  await page.evaluate(() => sessionStorage.setItem('fakeTranslator', '1'))
  await page.reload()
  const exact = new RegExp(`^${originalTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  await page.locator('.p-open').filter({ has: page.locator('.p-name', { hasText: exact }) }).first().click()
  await page.locator('.p-title', { hasText: originalTitle }).waitFor()
  dialog = await openTranslate(page, 'ja')
  await dialog.getByText(/downloads the Japanese language pack once/).waitFor()
  await dialog.getByRole('button', { name: 'Translate into Japanese' }).click()
  await dialog.getByText(/Downloading · \d+%/).waitFor()
  await page.locator('.p-title', { hasText: '(Japanese)' }).waitFor({ timeout: 30_000 })
  const japanese = await lines(page)
  assert.deepEqual(japanese, original.map((t) => `【${t}】`))
  log(`created during the click's activation: ${await page.evaluate(() => window.__fakeCreated)}`)

  // ── 4. Browser translator stalls ────────────────────────────────────────
  log('stalled: the browser never starts the French pack, switch to Opus-MT')
  await page.locator('.p-open').filter({ has: page.locator('.p-name', { hasText: exact }) }).first().click()
  await page.locator('.p-title', { hasText: exact }).waitFor()
  dialog = await openTranslate(page, 'fr')
  await dialog.getByRole('button', { name: 'Translate into French' }).click()
  const fallback = dialog.getByRole('button', { name: /Use the downloadable model instead/ })
  await fallback.waitFor({ timeout: 45_000 })
  await fallback.click()
  await page.locator('.p-title', { hasText: '(French)' }).waitFor({ timeout: MODEL_TIMEOUT })
  const french = await lines(page)
  log(`french: ${JSON.stringify(french)}`)
  assert.equal(french.length, original.length)
  assert.match(french.join(' '), /\b(réseau|connexion|ordinateur|rien|enregistr)/i)

  console.log('\nPASS: transcripts translate on the device with both engines, keeping every line, and a stalled browser translator can switch to Opus-MT.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./translate-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
