// Confidence check, run against the production build in Google Chrome.
//
// Transcribes the English fixture clip with the real Whisper model and checks:
// 1. Every word comes back with how sure Whisper was of it (0–1).
// 2. Words below the line are underlined, counted in the header, and F8
//    selects the next one and plays it.
// 3. "Mark as right" stops marking a word, can be undone, and is saved.
// 4. Typing over an unsure word stops marking it.
//
// So every step has words to work on, the test marks the clip's three least
// sure words unsure if fewer than three are below the line on their own.
//
// Usage: npm run test:confidence   (HEADED=1 to watch). Shares e2e/.profile
// with the other tests, so models download once.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = fileURLToPath(new URL('./fixtures/offline-check.wav', import.meta.url))
const PORT = 4191
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

const log = (...a) => console.log('·', ...a)

/** The open project's words, as saved. */
const savedWords = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('hushscribe')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const all = req.result.transaction('projects').objectStore('projects').getAll()
          all.onsuccess = () => {
            const p = all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]
            resolve(p.segments.flatMap((s) => s.words ?? []).map((w) => ({ text: w.text.trim(), c: w.confidence })))
          }
        }
      }),
  )
const unsureCount = async (page) => {
  const chip = page.locator('.unsure-summary')
  if (!(await chip.count())) return 0
  return Number((await chip.locator('button').first().innerText()).match(/\d+/)[0])
}

/** Reload and open the newest project again. */
async function reopen(page) {
  await page.reload()
  await page.locator('.p-open').first().click()
  await page.locator('.seg').first().waitFor()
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
    localStorage.removeItem('hushscribe.unsure')
  })
  // Start from the current build, not a cached service worker.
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
  await page.waitForTimeout(800)

  // 1. Every word has a confidence.
  const words = await savedWords(page)
  log('words:', words.map((w) => `${w.text} ${w.c?.toFixed(2)}`).join(' · '))
  assert.ok(words.length >= 10, `expected the clip's words, got ${words.length}`)
  assert.ok(
    words.every((w) => typeof w.c === 'number' && w.c >= 0 && w.c <= 1),
    'every word should have a confidence between 0 and 1',
  )
  assert.ok(words.filter((w) => w.c > 0.8).length >= words.length / 2, 'most words of a clear clip should be sure')

  // 2. Unsure words are counted, underlined, and F8 goes to them.
  let count = await unsureCount(page)
  log(`unsure on its own: ${count}`)
  if (count < 3) {
    // Make sure there are three to step through: mark the least sure words unsure by hand.
    log('lowering the three least sure words')
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const req = indexedDB.open('hushscribe')
          req.onsuccess = () => {
            const store = req.result.transaction('projects', 'readwrite').objectStore('projects')
            const all = store.getAll()
            all.onsuccess = () => {
              const p = all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]
              const ws = p.segments.flatMap((s) => s.words ?? [])
              for (const w of [...ws].sort((a, b) => a.confidence - b.confidence).slice(0, 3)) w.confidence = Math.min(w.confidence, 0.2)
              store.put(p).onsuccess = () => resolve()
            }
          }
        }),
    )
    await reopen(page)
    count = await unsureCount(page)
  }
  assert.ok(count >= 1, 'the header should count unsure words')
  const underlined = await page.evaluate(() => [...(CSS.highlights.get('unsure') ?? [])].map((r) => r.toString()))
  log(`unsure: ${count} (${underlined.join(', ')})`)
  assert.equal(underlined.length, count, 'each unsure word should be underlined')

  await page.locator('.editor-head').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('F8')
  await page.waitForFunction(() => (getSelection()?.toString() ?? '').trim().length > 0)
  const selected = (await page.evaluate(() => getSelection().toString())).trim()
  log('F8 selected:', selected)
  assert.ok(underlined.map((t) => t.trim()).includes(selected), 'F8 should select an unsure word')
  await page.waitForFunction(() => {
    const m = document.querySelector('audio, video')
    return m && !m.paused
  })
  // Headless Chrome can take a few seconds to start the sound after a reload.
  await page.waitForFunction(() => document.querySelector('audio, video')?.paused, null, { timeout: 30_000 })
  const stoppedAt = await page.evaluate(() => document.querySelector('audio, video').currentTime)
  log(`it played the word and stopped at ${stoppedAt.toFixed(2)} s`)
  assert.ok(stoppedAt > 0.3 && stoppedAt < 4, 'playback should stop just after the word, not run on')

  // 3. Mark as right, undo, redo, and it's saved.
  await page.getByRole('button', { name: 'Mark as right' }).click()
  await page.waitForFunction((n) => {
    const b = document.querySelector('.unsure-summary button')
    return (b ? Number(b.textContent.match(/\d+/)[0]) : 0) === n
  }, count - 1)
  await page.locator('.editor-head').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press(`${MOD}+z`)
  assert.equal(await unsureCount(page), count, 'undo should mark it again')
  await page.keyboard.press(`${MOD}+Shift+z`)
  assert.equal(await unsureCount(page), count - 1, 'redo should mark it right again')
  await page.waitForTimeout(800)
  await reopen(page)
  assert.equal(await unsureCount(page), count - 1, '"right" should be saved')
  log('marked as right, undone, redone and saved')

  // 4. Typing over an unsure word stops marking it.
  if (count > 1) {
    await page.locator('.editor-head').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('F8')
    await page.waitForFunction(() => (getSelection()?.toString() ?? '').trim().length > 0)
    await page.keyboard.type('fixed')
    await page.locator('.editor-head').click({ position: { x: 5, y: 5 } })
    await page.waitForFunction((n) => document.querySelectorAll('.unsure-summary').length === 0 || Number(document.querySelector('.unsure-summary button').textContent.match(/\d+/)[0]) === n, count - 2)
    log('typing over a word stopped marking it')
  }

  // The switch turns the underline off and on.
  if (await unsureCount(page)) {
    const toggle = page.locator('.unsure-summary button').first()
    await toggle.click()
    assert.equal(await page.evaluate(() => CSS.highlights.has('unsure')), false, 'the switch should hide the underline')
    await toggle.click()
    assert.equal(await page.evaluate(() => CSS.highlights.has('unsure')), true, 'the switch should bring the underline back')
    log('the switch hides and shows the underline')
  }
  console.log('\nPASS: words carry how sure Whisper was, and unsure ones can be found, checked and fixed.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./confidence-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close()
  process.exit(failed ? 1 : 0)
}
