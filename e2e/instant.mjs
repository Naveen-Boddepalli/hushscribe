// Instant model check (Moonshine), run against the production build in Google Chrome.
//
// 1. Transcribes the fixture clip with Whisper base (Fast) for reference.
// 2. Transcribes it with Instant on the graphics card and on the CPU, and
//    checks the text, that every word has a time and a confidence, and that
//    the times are close to Whisper's (Moonshine gives none of its own).
// 3. Checks the settings: picking Instant sets the language to English, and
//    another language or English translation falls back to Fast.
// 4. Transcribes Chrome's fake microphone live with Instant.
//
// Usage: npm run test:instant   (HEADED=1 to watch). Shares e2e/.profile with
// the other tests, so models download once (Moonshine base: 63–154 MB).
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = fileURLToPath(new URL('./fixtures/offline-check.wav', import.meta.url))
const PORT = 4193
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)
const norm = (t) => t.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** The newest project, as saved. */
const newest = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('hushscribe')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const all = req.result.transaction('projects').objectStore('projects').getAll()
          all.onsuccess = () => {
            const p = all.result.sort((a, b) => b.createdAt - a.createdAt)[0]
            resolve({ tier: p.tier, language: p.language, text: p.segments.map((s) => s.text).join(' '), words: p.segments.flatMap((s) => s.words ?? []).map((w) => ({ text: w.text.trim(), start: w.start, end: w.end, c: w.confidence })) })
          }
        }
      }),
  )

async function startFresh(page, settings) {
  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate((settings) => {
    for (const [k, v] of Object.entries(settings)) localStorage.setItem(`hushscribe.${k}`, v)
  }, settings)
  await page.goto(`${BASE}/app/`)
  const fresh = page.locator('button.new')
  if (await fresh.isEnabled().catch(() => false)) await fresh.click()
  await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })
}

async function transcribe(page, settings) {
  await startFresh(page, settings)
  const t0 = Date.now()
  await page.setInputFiles('.dropzone input[type=file]', clip)
  await page.locator('.status.ok').waitFor({ timeout: MODEL_TIMEOUT })
  const ms = Date.now() - t0
  await page.waitForTimeout(800)
  return { ...(await newest(page)), ms, label: await page.locator('.tb-meta').innerText() }
}

/** Median gap between the start times of words both transcripts have, matched in order. */
function timingGap(a, b) {
  const gaps = []
  let j = 0
  for (const w of a) {
    const k = b.findIndex((x, i) => i >= j && norm(x.text) === norm(w.text))
    if (k < 0) continue
    gaps.push(Math.abs(b[k].start - w.start))
    j = k + 1
  }
  gaps.sort((x, y) => x - y)
  return { matched: gaps.length, median: gaps[Math.floor(gaps.length / 2)] ?? Infinity, worst: gaps.at(-1) ?? Infinity }
}

function checkWords(r, name) {
  assert.match(norm(r.text), /works without a network connection/, `${name}: the text should be right, got "${r.text}"`)
  assert.ok(r.words.length >= 10, `${name}: every word should be kept`)
  for (let i = 0; i < r.words.length; i++) {
    const w = r.words[i]
    assert.ok(w.end >= w.start && w.start >= 0 && w.end <= 5.8, `${name}: "${w.text}" has a bad time ${w.start}–${w.end}`)
    if (i) assert.ok(w.start >= r.words[i - 1].start - 1e-6, `${name}: words should be in order`)
    assert.ok(typeof w.c === 'number' && w.c >= 0 && w.c <= 1, `${name}: "${w.text}" should have a confidence`)
  }
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const launch = (extra = {}) =>
  chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: !process.env.HEADED,
    viewport: { width: 1280, height: 860 },
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${clip}`],
    ...extra,
  })
let context = await launch()
let failed = false
try {
  let page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))
  // Start from the current build, not a cached service worker.
  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
  })
  const base = { task: 'transcribe', language: 'en', vocabulary: '' }

  // 1. Whisper for reference.
  const whisper = await transcribe(page, { ...base, tier: 'fast' })
  log(`Whisper base: ${(whisper.ms / 1000).toFixed(1)} s · ${whisper.text}`)

  // 2. Instant on the graphics card.
  const gpu = await transcribe(page, { ...base, tier: 'instant' })
  log(`Instant (${gpu.label.match(/Moonshine[^\n·)]*/)?.[0] ?? gpu.label}): ${(gpu.ms / 1000).toFixed(1)} s · ${gpu.text}`)
  assert.equal(gpu.tier, 'instant')
  assert.match(gpu.label, /Moonshine/, 'the project should say which model made it')
  checkWords(gpu, 'Instant')
  const gap = timingGap(gpu.words, whisper.words)
  log(`word times vs Whisper: ${gap.matched} words matched, median ${gap.median.toFixed(2)} s apart, worst ${gap.worst.toFixed(2)} s`)
  assert.ok(gap.matched >= 10 && gap.median < 0.35 && gap.worst < 0.9, 'Instant word times should be close to Whisper’s')
  log('words:', gpu.words.map((w) => `${w.text} ${w.start.toFixed(2)} ${w.c.toFixed(2)}`).join(' · '))

  // 3. Settings: picking Instant means English; other languages fall back to Fast.
  await startFresh(page, { ...base, tier: 'fast', language: 'auto' })
  await page.getByRole('radio', { name: /Instant/ }).click()
  assert.equal(await page.locator('.setup-row select').first().inputValue(), 'en', 'picking Instant should set the language to English')
  await page.locator('.setup-row select').first().selectOption('hi')
  await page.getByText(/Instant knows only English, so Fast \(Whisper base\) is used/).waitFor()
  await page.locator('.setup-row select').first().selectOption('en')
  await page.getByRole('button', { name: 'English translation' }).click()
  await page.getByText(/Instant knows only English and can’t translate/).waitFor()
  await page.getByRole('button', { name: 'Spoken language', exact: true }).click()
  assert.equal(await page.getByText(/Instant knows only English/).count(), 0, 'no note when Instant can do the job')
  log('settings: Instant sets English, and falls back to Fast for Hindi and for translation')

  // 4. Live, with Instant.
  await page.getByRole('button', { name: 'Microphone' }).click()
  await page.locator('.seg', { hasText: /network/i }).first().waitFor({ timeout: MODEL_TIMEOUT })
  const firstAt = await page.locator('.live-time').innerText()
  log(`live: first line at ${firstAt}`)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.locator('.live-panel').waitFor({ state: 'detached', timeout: 60_000 })
  await page.waitForTimeout(800)
  const live = await newest(page)
  assert.equal(live.tier, 'instant')
  assert.ok(live.words.length >= 10 && /network/i.test(live.text), 'live with Instant should transcribe the microphone')
  log(`live: ${live.words.length} words`)

  // 2b. Instant on the CPU (no WebGPU).
  await context.close()
  context = await launch()
  page = context.pages()[0] ?? (await context.newPage())
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }))
  const cpu = await transcribe(page, { ...base, tier: 'instant' })
  log(`Instant on the CPU: ${(cpu.ms / 1000).toFixed(1)} s · ${cpu.text}`)
  checkWords(cpu, 'Instant on the CPU')
  assert.equal(norm(cpu.text), norm(gpu.text), 'the CPU and the graphics card should hear the same words')

  console.log('\nPASS: Instant (Moonshine) transcribes files and live speech, with word times close to Whisper’s.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./instant-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close()
  process.exit(failed ? 1 : 0)
}
