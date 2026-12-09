// Save-dialog check, run against the production build in Google Chrome.
//
// Playwright can't click through the operating system's save dialog, so the test
// stands in for window.showSaveFilePicker with a fake that records what the app
// writes. It checks that:
// 1. a transcript export asks for a file and writes the right contents to it;
// 2. closing the dialog saves nothing;
// 3. the MP4 export asks before rendering and writes a real MP4;
// 4. without the API (Firefox, Safari) exports fall back to a normal download.
// The video is recorded in the page from the fixture clip, so no extra file is needed.
//
// Usage: npm run test:save   (HEADED=1 to watch). Shares e2e/.profile with the
// other tests, so the speech model downloads once.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = readFileSync(new URL('./fixtures/offline-check.wav', import.meta.url)).toString('base64')
const PORT = 4181
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000

const log = (...a) => console.log('·', ...a)

/** Recording of what the app wrote through the fake save dialog. */
const saves = (page) => page.evaluate(() => window.__save)

async function exportAs(page, ext) {
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem').filter({ hasText: `.${ext}` }).click()
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 860 },
  acceptDownloads: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
})
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))

  await page.addInitScript(() => {
    window.__save = { mode: 'ok', calls: [], files: [] }
    const fake = async (opts) => {
      window.__save.calls.push(opts)
      if (window.__save.mode === 'abort') throw new DOMException('The user aborted a request.', 'AbortError')
      const name = opts.suggestedName
      return {
        kind: 'file',
        name,
        createWritable: async () => {
          const parts = []
          return {
            write: async (d) => void parts.push(d),
            abort: async () => {},
            close: async () => {
              const b = new Blob(parts)
              const head = new TextDecoder().decode(await b.slice(4, 8).arrayBuffer())
              window.__save.files.push({ name, size: b.size, head, text: b.size < 100_000 ? await b.text() : '' })
            },
          }
        },
      }
    }
    // Chrome has the real one; replace the property so the test controls it.
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, writable: true, value: fake })
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.removeItem('hushscribe.vocabulary')
  })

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

  log('recording a short video from the clip')
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const ac = new AudioContext()
    await ac.resume()
    const audio = await ac.decodeAudioData(bytes.buffer)
    const src = ac.createBufferSource()
    src.buffer = audio
    const dest = ac.createMediaStreamDestination()
    src.connect(dest)
    const canvas = Object.assign(document.createElement('canvas'), { width: 360, height: 640 })
    const ctx = canvas.getContext('2d')
    let n = 0
    const draw = () => {
      ctx.fillStyle = `hsl(${(n++ * 3) % 360} 50% 40%)`
      ctx.fillRect(0, 0, 360, 640)
    }
    draw()
    const timer = setInterval(draw, 33)
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()])
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
    const chunks = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise((r) => (rec.onstop = r))
    rec.start()
    src.start()
    await new Promise((r) => (src.onended = r))
    rec.stop()
    await done
    clearInterval(timer)
    const file = new File(chunks, 'clip.webm', { type: 'video/webm' })
    const input = document.querySelector('.dropzone input[type=file]')
    const dt = new DataTransfer()
    dt.items.add(file)
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, clip)

  log('transcribing')
  const outcome = await Promise.race([
    page.locator('.status.ok').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'ok'),
    page.locator('.status.error').waitFor({ timeout: MODEL_TIMEOUT }).then(() => 'error'),
  ])
  if (outcome === 'error') throw new Error(`Transcription failed: ${await page.locator('.status.error').innerText()}`)

  // ── 1. Transcript export through the dialog ─────────────────────────────
  log('export: plain text through the save dialog')
  await exportAs(page, 'txt')
  await page.waitForFunction(() => window.__save.files.length === 1)
  let s = await saves(page)
  assert.equal(s.calls[0].suggestedName, 'clip.txt')
  assert.deepEqual(s.calls[0].types, [{ description: 'Plain text', accept: { 'text/plain': ['.txt'] } }])
  assert.equal(s.files[0].name, 'clip.txt')
  assert.match(s.files[0].text, /network/i)
  await page.locator('.toast', { hasText: 'Saved clip.txt' }).waitFor()

  // ── 2. Closing the dialog ───────────────────────────────────────────────
  log('export: closing the dialog saves nothing')
  await page.evaluate(() => (window.__save.mode = 'abort'))
  await exportAs(page, 'srt')
  await page.waitForFunction(() => window.__save.calls.length === 2)
  await page.getByRole('button', { name: /MP4 with captions/ }).click()
  await page.waitForFunction(() => window.__save.calls.length === 3)
  await page.waitForTimeout(500)
  s = await saves(page)
  assert.equal(s.files.length, 1, 'nothing should be written after the dialog is closed')
  assert.equal(await page.locator('.burn-progress').count(), 0, 'the MP4 export should not start')

  // ── 3. MP4 export ───────────────────────────────────────────────────────
  log('export: MP4 with captions through the save dialog')
  await page.evaluate(() => (window.__save.mode = 'ok'))
  await page.getByRole('button', { name: /MP4 with captions/ }).click()
  await page.waitForFunction(() => window.__save.files.length === 2, null, { timeout: 180_000 })
  s = await saves(page)
  assert.equal(s.files[1].name, 'clip-captioned.mp4')
  assert.equal(s.files[1].head, 'ftyp', 'the file should be an MP4')
  assert.ok(s.files[1].size > 10_000, `the MP4 should have content (${s.files[1].size} bytes)`)
  log(`MP4 written: ${(s.files[1].size / 1e3).toFixed(0)} kB`)

  // ── 4. No File System Access API ────────────────────────────────────────
  log('export: download fallback without the API')
  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined }))
  const [download] = await Promise.all([page.waitForEvent('download'), exportAs(page, 'srt')])
  assert.equal(download.suggestedFilename(), 'clip.srt')
  assert.match(readFileSync(await download.path(), 'utf8'), /-->/)
  await page.locator('.toast', { hasText: 'check your downloads' }).waitFor()

  console.log('\nPASS: exports save through the dialog, and download where it is missing.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
