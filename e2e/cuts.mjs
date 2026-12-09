// Edit-by-text check, run against the production build in Google Chrome.
//
// Records an 8-second video in the page where every second has its own colour
// and its own tone (second k: hue k×45°, 300 + 100k Hz), writes a project for it
// with one line per second ("Second zero" … "Second six", nothing in the last
// second), then:
// 1. cuts line 3 with its scissors button and the word "four" with ⌘/Ctrl+⇧X,
//    and checks the strike-through, the timeline, undo and redo;
// 2. plays across the cut and checks playback jumps over it;
// 3. exports SubRip and checks the cut text is gone and later lines moved up;
// 4. exports the edited video, the edited audio and the captioned MP4, and
//    checks each is 1.5 s shorter than the recording (line 3 and the pause after it, "four" and
//    the pause after it), with the right colour and tone either side
//    of the cut (so frames and sound were cut in the same place);
// 5. shortens pauses (the silent last second) and puts everything back.
// A stand-in save dialog collects the files, as in the save test.
//
// Usage: npm run test:cuts   (HEADED=1 to watch). No models are downloaded.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const PORT = 4188
const BASE = `http://localhost:${PORT}`
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
const NAME = 'Eight seconds (cuts test).webm'
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six']

const log = (...a) => console.log('·', ...a)

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 900 },
  args: ['--autoplay-policy=no-user-gesture-required'],
})
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.addInitScript(() => {
    window.__save = { files: [] }
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      writable: true,
      value: async (opts) => ({
        kind: 'file',
        name: opts.suggestedName,
        createWritable: async () => {
          const parts = []
          return {
            write: async (d) => void parts.push(d),
            abort: async () => {},
            close: async () => {
              const blob = new Blob(parts)
              window.__save.files.push({ name: opts.suggestedName, blob, text: blob.size < 100_000 ? await blob.text() : '' })
            },
          }
        },
      }),
    })
  })

  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
  })
  await page.goto(`${BASE}/app/`)
  await page.locator('.dropzone, .workspace').first().waitFor({ timeout: 60_000 })

  log('recording an 8-second video, one colour and tone per second')
  const recorded = await page.evaluate(
    async ({ name, words }) => {
      const ac = new AudioContext()
      await ac.resume()
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      gain.gain.value = 0.3
      const dest = ac.createMediaStreamDestination()
      osc.connect(gain).connect(dest)
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 })
      const ctx = canvas.getContext('2d')
      const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()])
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
      const chunks = []
      rec.ondataavailable = (e) => chunks.push(e.data)
      const stopped = new Promise((r) => (rec.onstop = r))
      const t0 = ac.currentTime + 0.05
      for (let k = 0; k < 8; k++) osc.frequency.setValueAtTime(300 + 100 * k, t0 + k)
      const draw = () => {
        const k = Math.min(7, Math.max(0, Math.floor(ac.currentTime - t0)))
        ctx.fillStyle = `hsl(${k * 45} 100% 50%)`
        ctx.fillRect(0, 0, 320, 240)
      }
      draw()
      const timer = setInterval(draw, 10)
      osc.start()
      rec.start()
      await new Promise((r) => setTimeout(r, 8100))
      rec.stop()
      await stopped
      clearInterval(timer)
      osc.stop()
      const media = new Blob(chunks, { type: 'video/webm' })

      const segments = words.map((w, k) => ({
        id: `s${k}`,
        start: k,
        end: k + 0.9,
        text: `Second ${w}`,
        words: [
          { text: 'Second', start: k, end: k + 0.4 },
          { text: ` ${w}`, start: k + 0.5, end: k + 0.9 },
        ],
      }))
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('hushscribe', 1)
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const all = await new Promise((res) => {
        const r = db.transaction('projects').objectStore('projects').getAll()
        r.onsuccess = () => res(r.result)
      })
      const tx = db.transaction('projects', 'readwrite')
      for (const p of all) if (p.name === name) tx.objectStore('projects').delete(p.id)
      tx.objectStore('projects').put({
        id: 'cuts-test',
        name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        mediaType: 'video/webm',
        media,
        duration: 8,
        language: 'en',
        tier: 'fast',
        task: 'transcribe',
        segments,
        processedSeconds: 8,
        complete: true,
      })
      await new Promise((res) => (tx.oncomplete = res))
      // The recording runs a little past 8 s; edited lengths are measured against it.
      return (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await media.arrayBuffer())).duration
    },
    { name: NAME, words: WORDS },
  )
  log(`recorded ${recorded.toFixed(2)} s`)
  await page.reload()
  await page.locator('.p-open', { hasText: NAME }).first().click()
  await page.locator('.p-title', { hasText: NAME }).waitFor()
  const rows = page.locator('.seg')
  await rows.nth(6).waitFor()

  // ── 1. Cutting ──────────────────────────────────────────────────────────
  log('cut line 3 with its scissors, and "four" with the shortcut')
  await rows.nth(2).hover()
  await rows.nth(2).getByRole('button', { name: 'Cut from video' }).click()
  await page.locator('.seg.cut').waitFor()
  assert.equal(await page.locator('.seg.cut').count(), 1)
  assert.equal(await rows.nth(2).evaluate((el) => el.classList.contains('cut')), true)

  await rows.nth(4).locator('.text').evaluate((el) => {
    el.focus()
    const r = document.createRange()
    r.setStart(el.firstChild, 7)
    r.setEnd(el.firstChild, 11)
    getSelection().removeAllRanges()
    getSelection().addRange(r)
  })
  await page.keyboard.press(`${MOD}+Shift+X`)
  await page.waitForFunction(() => CSS.highlights.get('cut')?.size === 1)
  assert.equal(await page.evaluate(() => [...CSS.highlights.get('cut')][0].toString()), 'four')
  assert.equal(await page.locator('.tl-cut').count(), 2)
  assert.match(await page.locator('.cut-summary').innerText(), /2 cuts, 1.5 s shorter/)

  log('undo and redo the word cut')
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press(`${MOD}+Z`)
  await page.waitForFunction(() => !CSS.highlights.get('cut')?.size && document.querySelectorAll('.tl-cut').length === 1)
  await page.keyboard.press(`${MOD}+Shift+Z`)
  await page.waitForFunction(() => CSS.highlights.get('cut')?.size === 1 && document.querySelectorAll('.tl-cut').length === 2)

  // ── 2. Playback skips the cut ───────────────────────────────────────────
  log('playback jumps over the cut')
  const seen = await page.evaluate(async () => {
    const m = document.querySelector('video')
    m.muted = true
    m.currentTime = 1.5
    await new Promise((r) => m.addEventListener('seeked', r, { once: true }))
    const times = []
    let raf = 0
    const watch = () => {
      times.push(m.currentTime)
      raf = requestAnimationFrame(watch)
    }
    await m.play()
    watch()
    await new Promise((r) => {
      const t = setInterval(() => m.currentTime > 3.4 && (clearInterval(t), r()), 20)
    })
    cancelAnimationFrame(raf)
    m.pause()
    return times
  })
  const inside = seen.filter((t) => t > 2.1 && t < 2.9)
  assert.deepEqual(inside, [], `playback should skip 2–3 s, saw ${inside.map((t) => t.toFixed(2)).join(', ')}`)

  // ── 3. Subtitles follow the edited version ──────────────────────────────
  log('SubRip export leaves out the cut text')
  await page.getByRole('button', { name: 'Export' }).click()
  assert.equal(await page.locator('.menu-check input').isChecked(), true)
  await page.getByRole('menuitem').filter({ hasText: '.srt' }).click()
  await page.waitForFunction(() => window.__save.files.length === 1)
  const srt = await page.evaluate(() => window.__save.files[0].text)
  assert.doesNotMatch(srt, /Second two/)
  assert.match(srt, /00:00:02,000 --> 00:00:02,900\nSecond three/, 'line three moves up by the cut line and its pause')
  assert.match(srt, /00:00:03,000 --> 00:00:03,400\nSecond\n/, '"four" is cut, so its line reads "Second" and ends with it')
  assert.match(srt, /00:00:03,500 --> 00:00:04,400\nSecond five/, 'line five moves up by 1.5 s')

  // ── 4. Media exports ────────────────────────────────────────────────────
  /** Duration, the colour (hue) and tone (Hz) at given times of a saved file. */
  const analyse = (index, at) =>
    page.evaluate(
      async ({ index, at }) => {
        const { blob, name } = window.__save.files[index]
        const out = { name, size: blob.size, samples: [] }
        const ac = new OfflineAudioContext(1, 1, 48000)
        const audio = await ac.decodeAudioData(await blob.arrayBuffer())
        out.audioDuration = audio.duration
        const data = audio.getChannelData(0)
        const tone = (t) => {
          const a = Math.round((t - 0.1) * audio.sampleRate)
          const b = Math.round((t + 0.1) * audio.sampleRate)
          let crossings = 0
          for (let i = a + 1; i < b; i++) if (data[i - 1] < 0 !== data[i] < 0) crossings++
          return Math.round(crossings / 2 / 0.2)
        }
        let video = null
        if (blob.type !== 'audio/mp4' && !name.endsWith('.m4a')) {
          video = document.createElement('video')
          video.muted = true
          video.src = URL.createObjectURL(blob)
          await new Promise((r) => (video.onloadedmetadata = r))
          out.videoDuration = video.duration
        }
        const canvas = new OffscreenCanvas(16, 16)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        for (const t of at) {
          const s = { t, hz: tone(t) }
          if (video) {
            video.currentTime = t
            await new Promise((r) => (video.onseeked = r))
            // Sample the left edge: the captioned export draws text in the middle.
            ctx.drawImage(video, 0, 0, 8, video.videoHeight, 0, 0, 16, 16)
            const [r, g, b] = ctx.getImageData(8, 8, 1, 1).data
            const max = Math.max(r, g, b) / 255
            const min = Math.min(r, g, b) / 255
            const d = max - min
            let h = 0
            if (d > 0.1) {
              const R = r / 255
              const G = g / 255
              const B = b / 255
              h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
              h = Math.round(((h * 60) + 360) % 360)
            }
            s.hue = h
          }
          out.samples.push(s)
        }
        return out
      },
      { index, at },
    )
  const hueOf = (k) => k * 45
  const near = (a, b, tol) => Math.abs(a - b) <= tol
  const hueNear = (h, want) => Math.min(Math.abs(h - want), 360 - Math.abs(h - want)) <= 16
  /** Edited times and the original second each should show: 0–2 as before, 2–3.5 is 3–4.5, 3.5 on is 5 on. */
  const checks = [
    { t: 1.5, k: 1 },
    { t: 2.5, k: 3 },
    { t: 3.3, k: 4 },
    { t: 4.0, k: 5 },
  ]
  function verify(r, label, video) {
    log(`${label}: ${(r.size / 1e3).toFixed(0)} kB, audio ${r.audioDuration.toFixed(2)} s${video ? `, video ${r.videoDuration.toFixed(2)} s` : ''}; ${r.samples.map((s) => `${s.t}s ${s.hz} Hz${video ? ` hue ${s.hue}` : ''}`).join(' · ')}`)
    const want = recorded - 1.5
    assert.ok(near(r.audioDuration, want, 0.12), `${label}: audio should be ${want.toFixed(2)} s, got ${r.audioDuration}`)
    if (video) assert.ok(near(r.videoDuration, want, 0.12), `${label}: video should be ${want.toFixed(2)} s, got ${r.videoDuration}`)
    r.samples.forEach((s, i) => {
      const k = checks[i].k
      assert.ok(near(s.hz, 300 + 100 * k, 25), `${label} at ${s.t} s: tone should be ${300 + 100 * k} Hz (second ${k}), got ${s.hz}`)
      if (video) assert.ok(hueNear(s.hue, hueOf(k)), `${label} at ${s.t} s: colour should be hue ${hueOf(k)} (second ${k}), got ${s.hue}`)
    })
  }

  log('export: edited video without captions')
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: /Video without captions/ }).click()
  await page.waitForFunction(() => window.__save.files.length === 2, null, { timeout: 120_000 })
  const vid = await analyse(1, checks.map((c) => c.t))
  assert.equal(vid.name, 'Eight seconds (cuts test)-edited.mp4')
  verify(vid, 'video', true)

  log('export: edited audio')
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: /^Audio/ }).click()
  await page.waitForFunction(() => window.__save.files.length === 3, null, { timeout: 120_000 })
  const aud = await analyse(2, checks.map((c) => c.t))
  assert.equal(aud.name, 'Eight seconds (cuts test)-edited.m4a')
  verify(aud, 'audio', false)

  log('export: MP4 with captions')
  await page.getByRole('button', { name: /MP4 with captions/ }).click()
  await page.waitForFunction(() => window.__save.files.length === 4, null, { timeout: 120_000 })
  verify(await analyse(3, checks.map((c) => c.t)), 'captioned', true)

  // ── 5. Pauses and putting it all back ───────────────────────────────────
  log('shorten pauses, then put everything back')
  await page.getByRole('button', { name: 'Shorten pauses' }).click()
  await page.locator('.toast', { hasText: 'Shortened 1 pause' }).waitFor()
  assert.equal(await page.locator('.tl-cut').count(), 3)
  await page.getByRole('button', { name: 'Put all back' }).click()
  await page.waitForFunction(() => !document.querySelector('.tl-cut') && !document.querySelector('.seg.cut') && !CSS.highlights.get('cut')?.size)
  // The app saves 400 ms after a change.
  await page.waitForTimeout(800)
  await page.reload()
  await page.locator('.p-open', { hasText: NAME }).first().click()
  await rows.nth(6).waitFor()
  assert.equal(await page.locator('.tl-cut').count(), 0, 'putting back is saved')

  console.log('\nPASS: cuts are struck through, skipped while playing, and left out of every export, in step.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./cuts-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
