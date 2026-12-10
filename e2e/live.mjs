// Live transcription check, run against the production build in Google Chrome.
//
// Chrome's fake microphone plays the fixture clip ("Hushscribe works without a
// network connection…", 5.7 s) on a loop. The test:
// 1. transcribes the microphone live: lines must appear while recording, in
//    order, with times inside the recording;
// 2. stops, and checks the recording becomes the project's media, with a real
//    length, and that it is all still there after a reload;
// 3. shares a tab (a stand-in for the picker, playing the same clip with a
//    picture) and checks it becomes a video project;
// 4. checks a tab shared without sound is refused with a clear message, and
//    that discarding a recording leaves nothing behind.
//
// Usage: npm run test:live   (HEADED=1 to watch). Shares e2e/.profile with
// the other tests, so the speech model downloads once.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const fixture = fileURLToPath(new URL('./fixtures/offline-check.wav', import.meta.url))
const clip = readFileSync(fixture).toString('base64')
const PORT = 4190
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 900 },
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${fixture}`, '--autoplay-policy=no-user-gesture-required'],
})
await context.grantPermissions(['microphone'], { origin: BASE })
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.addInitScript((b64) => {
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.setItem('hushscribe.language', 'auto')
    localStorage.removeItem('hushscribe.vocabulary')
    // Stand-in for the tab picker: the clip on a loop, with a moving picture, or no sound at all.
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
      const ctx = canvas.getContext('2d')
      let n = 0
      setInterval(() => {
        ctx.fillStyle = `hsl(${n++ % 360} 60% 45%)`
        ctx.fillRect(0, 0, 640, 360)
      }, 33)
      const tracks = canvas.captureStream(30).getVideoTracks()
      if (sessionStorage.getItem('tab') !== 'silent') {
        const ac = new AudioContext()
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const src = ac.createBufferSource()
        src.buffer = await ac.decodeAudioData(bytes.buffer)
        src.loop = true
        const dest = ac.createMediaStreamDestination()
        src.connect(dest)
        src.start()
        tracks.push(...dest.stream.getAudioTracks())
      }
      return new MediaStream(tracks)
    }
  }, clip)

  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
  })
  await page.goto(`${BASE}/app/`)
  const fresh = page.locator('button.new')
  if (await fresh.isEnabled().catch(() => false)) await fresh.click()
  await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })

  /** Lines in the editor: [time label, text]. */
  const lines = () => page.locator('.seg').evaluateAll((els) => els.map((e) => [e.querySelector('.ts').textContent, e.querySelector('.text').textContent]))

  // ── 1. Microphone, live ─────────────────────────────────────────────────
  log('microphone: recording')
  await page.getByRole('button', { name: 'Microphone' }).click()
  await page.locator('.live-panel').waitFor()
  const level = await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.live-meter')).getPropertyValue('--level')) > 0.05, null, { timeout: 20_000 }).then(
    () => true,
    () => false,
  )
  assert.ok(level, 'the level meter should move')
  const watch = setInterval(async () => {
    const st = await page.locator('.live-status').innerText().catch(() => '')
    const t = await page.locator('.live-time').innerText().catch(() => '')
    if (process.env.DEBUG) log(`  ${t} ${st} · ${await page.locator('.seg').count()} lines`)
  }, 3000)
  await page.locator('.seg', { hasText: /network/i }).first().waitFor({ timeout: MODEL_TIMEOUT })
  clearInterval(watch)
  const firstAt = await page.locator('.live-time').innerText()
  log(`first line at ${firstAt} into the recording`)
  /** Seconds the live panel says it has heard. */
  const heardAtLeast = (s) =>
    page.waitForFunction((s) => (document.querySelector('.live-time')?.textContent ?? '0:00').split(':').reduce((a, x) => a * 60 + Number(x), 0) >= s, s, { timeout: 120_000 })
  // Let the clip play about four more times.
  await heardAtLeast(firstAt.split(':').reduce((a, x) => a * 60 + Number(x), 0) + 22)
  const during = await lines()
  log(`during: ${during.length} lines, e.g. ${during.slice(0, 3).map(([t, x]) => `${t} ${x}`).join(' | ')}`)
  assert.ok(during.length >= 4, `lines should keep coming while recording, got ${during.length}`)
  const status = await page.locator('.live-status').innerText()
  log(`status: ${status}`)

  log('microphone: stop')
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.locator('.toast', { hasText: 'Recording saved' }).waitFor({ timeout: 120_000 })
  await page.locator('.live-panel').waitFor({ state: 'detached' })
  const audio = page.locator('audio')
  await audio.waitFor()
  const length = await audio.evaluate(async (a) => {
    if (!Number.isFinite(a.duration) || !a.duration) await new Promise((r) => a.addEventListener('loadedmetadata', r, { once: true }))
    return a.duration
  })
  const after = await lines()
  const toSec = (t) => t.split(':').reduce((s, x) => s * 60 + Number(x), 0)
  log(`saved: ${length.toFixed(1)} s of audio, ${after.length} lines`)
  assert.ok(Number.isFinite(length) && length > 20, `the recording should have a real length, got ${length}`)
  assert.ok(after.length >= during.length, 'stopping keeps every line')
  const times = after.map(([t]) => toSec(t))
  assert.deepEqual([...times].sort((a, b) => a - b), times, 'lines stay in order')
  assert.ok(times.at(-1) <= length, 'line times sit inside the recording')
  const text = after.map(([, x]) => x).join(' ')
  assert.match(text, /without a network connection/i)
  assert.match(text, /leaves this computer/i)
  const name = await page.locator('.p-title').innerText()
  assert.match(name, /^Recording /)

  log('reload: it was saved')
  await page.waitForTimeout(800)
  await page.reload()
  await page.locator('.p-open', { hasText: name }).first().click()
  await page.locator('.seg').first().waitFor()
  assert.equal((await lines()).length, after.length)
  const reloaded = await page.locator('audio').evaluate(async (a) => {
    if (!Number.isFinite(a.duration) || !a.duration) await new Promise((r) => a.addEventListener('loadedmetadata', r, { once: true }))
    return a.duration
  })
  assert.ok(Math.abs(reloaded - length) < 0.5)

  // ── 2. A tab, with its picture ──────────────────────────────────────────
  log('tab: recording')
  await page.locator('button.new').click()
  await page.getByRole('button', { name: 'A browser tab' }).click()
  await page.locator('.live-panel.has-video').waitFor()
  await page.locator('.seg', { hasText: /network/i }).first().waitFor({ timeout: 60_000 })
  await heardAtLeast(12)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.locator('.toast', { hasText: 'Recording saved' }).last().waitFor({ timeout: 120_000 })
  const vid = await page.locator('video').first().evaluate(async (v) => {
    if (!Number.isFinite(v.duration) || !v.duration) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }))
    return { duration: v.duration, width: v.videoWidth }
  })
  log(`tab saved: video ${vid.duration.toFixed(1)} s, ${vid.width}px wide`)
  assert.ok(Number.isFinite(vid.duration) && vid.duration > 10, 'the tab recording has a real length')
  assert.equal(vid.width, 640)
  assert.match(await page.locator('.p-title').innerText(), /^Tab recording /)

  // ── 3. No sound shared, and discarding ──────────────────────────────────
  log('tab without sound is refused')
  await page.locator('button.new').click()
  await page.evaluate(() => sessionStorage.setItem('tab', 'silent'))
  await page.getByRole('button', { name: 'A browser tab' }).click()
  await page.locator('.toast', { hasText: 'No sound was shared' }).waitFor()
  await page.evaluate(() => sessionStorage.removeItem('tab'))

  log('discarding leaves nothing behind')
  const before = await page.locator('.p-open').count()
  await page.getByRole('button', { name: 'Microphone' }).click()
  await page.locator('.live-panel').waitFor()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Discard the recording' }).click()
  await page.locator('.dropzone:not(.disabled)').waitFor()
  await page.waitForTimeout(800)
  assert.equal(await page.locator('.p-open').count(), before)

  console.log('\nPASS: live transcription works from the microphone and a tab, and the recordings are kept.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./live-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
