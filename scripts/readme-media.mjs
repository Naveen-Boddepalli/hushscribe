// Regenerates the README's screenshots and captions GIF from the real app.
//
//   npm run media:readme
//
// macOS only (uses `say` and `afconvert` to make a synthetic two-voice
// interview). Steps: record a vertical demo video from that audio in Chrome,
// open it in the app (Vite dev server), transcribe it, find and name the
// speakers, style the captions, then take light and dark screenshots and draw
// a GIF with the app's own caption renderer. Output goes to docs/images/.
// Shares the test browser profile (e2e/.profile), so models download once.
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'docs/images')
const work = await mkdtemp(join(tmpdir(), 'hushscribe-media-'))
const log = (...a) => console.log('·', ...a)

// ── 1. A short synthetic interview ─────────────────────────────────────────
const LINES = [
  ['Samantha', "Welcome back to the show. Today I'm talking with Daniel about private transcription."],
  ['Daniel', 'Thanks for having me. The idea is simple. Your recordings never leave your computer.'],
  ['Samantha', 'So how does it work without a server?'],
  ['Daniel', 'The speech model runs right in the browser, on your own graphics card.'],
  ['Samantha', 'And it can tell who is speaking?'],
  ['Daniel', 'Yes. It finds each voice, and you can give them names, like you see here.'],
]
const RATE = 16000

/** PCM samples of a 16-bit mono WAV (walks the chunks to find "data"). */
function pcm(buf) {
  let p = 12
  while (p < buf.length) {
    const id = buf.toString('ascii', p, p + 4)
    const size = buf.readUInt32LE(p + 4)
    if (id === 'data') return buf.subarray(p + 8, p + 8 + size)
    p += 8 + size + (size % 2)
  }
  throw new Error('no data chunk')
}

function wav(samples) {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + samples.length, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(1, 22)
  h.writeUInt32LE(RATE, 24)
  h.writeUInt32LE(RATE * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(samples.length, 40)
  return Buffer.concat([h, samples])
}

const parts = []
const gap = Buffer.alloc(Math.round(RATE * 0.35) * 2)
for (const [i, [voice, text]] of LINES.entries()) {
  const aiff = join(work, `${i}.aiff`)
  const w = join(work, `${i}.wav`)
  execFileSync('say', ['-v', voice, '-o', aiff, text])
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', '1', aiff, w])
  parts.push(pcm(await readFile(w)), gap)
}
const interview = wav(Buffer.concat([gap, ...parts]))
log(`interview: ${(interview.length / 2 / RATE).toFixed(1)} s`)

// ── 2. Browser + dev server ────────────────────────────────────────────────
const PORT = 5181
const BASE = `http://localhost:${PORT}`
const server = await createServer({ root, logLevel: 'warn', server: { port: PORT, strictPort: true } })
await server.listen()
const context = await chromium.launchPersistentContext(join(root, 'e2e/.profile'), {
  channel: 'chrome',
  headless: !process.env.HEADED,
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
  args: ['--autoplay-policy=no-user-gesture-required'],
})
const page = context.pages()[0] ?? (await context.newPage())
page.on('pageerror', (e) => console.error('page error:', e.message))

try {
  // ── 3. Record a vertical "podcast clip" from the interview ──────────────
  await page.goto(`${BASE}/privacy/`)
  log('recording the demo video (real time)…')
  const videoB64 = await page.evaluate(async (wavB64) => {
    const bytes = Uint8Array.from(atob(wavB64), (c) => c.charCodeAt(0))
    const ac = new AudioContext()
    await ac.resume()
    const audio = await ac.decodeAudioData(bytes.buffer)
    const W = 720
    const H = 1280
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    const src = ac.createBufferSource()
    src.buffer = audio
    const analyser = ac.createAnalyser()
    analyser.fftSize = 128
    analyser.smoothingTimeConstant = 0.75
    const dest = ac.createMediaStreamDestination()
    src.connect(analyser)
    src.connect(dest)
    const bins = new Uint8Array(analyser.frequencyBinCount)
    const t0 = performance.now()
    let running = true
    const draw = () => {
      const t = (performance.now() - t0) / 1000
      const g = ctx.createLinearGradient(0, 0, W, H)
      g.addColorStop(0, '#1d2340')
      g.addColorStop(1, '#3a2a52')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      // Slow glow drifting behind the bars.
      const gx = W / 2 + Math.sin(t * 0.6) * 140
      const glow = ctx.createRadialGradient(gx, 520, 20, gx, 520, 420)
      glow.addColorStop(0, 'rgba(124,150,255,0.45)')
      glow.addColorStop(1, 'rgba(124,150,255,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.font = '600 34px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('The Quiet Desk', W / 2, 170)
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      ctx.font = '400 24px system-ui, -apple-system, sans-serif'
      ctx.fillText('Episode 12 · Private by default', W / 2, 212)
      analyser.getByteFrequencyData(bins)
      const n = 21
      const bw = 18
      const gapW = 10
      const x0 = W / 2 - (n * bw + (n - 1) * gapW) / 2
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      for (let i = 0; i < n; i++) {
        const v = bins[2 + Math.abs(i - 10) * 2] / 255
        const bh = 16 + v * 300
        ctx.beginPath()
        ctx.roundRect(x0 + i * (bw + gapW), 520 - bh / 2, bw, bh, bw / 2)
        ctx.fill()
      }
      if (running) requestAnimationFrame(draw)
    }
    draw()
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()])
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 2_500_000 })
    const chunks = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise((r) => (rec.onstop = r))
    rec.start(1000)
    src.start()
    await new Promise((r) => (src.onended = r))
    await new Promise((r) => setTimeout(r, 300))
    rec.stop()
    await stopped
    running = false
    const blob = new Blob(chunks, { type: 'video/webm' })
    const buf = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return btoa(s)
  }, interview.toString('base64'))
  const video = join(work, 'the-quiet-desk-ep12.webm')
  await writeFile(video, Buffer.from(videoB64, 'base64'))
  log('video recorded')

  // ── 4. Use the app like a person would ──────────────────────────────────
  await page.goto(`${BASE}/app/`)
  // Start from an empty project list (this is the test profile, not anyone's real projects).
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.deleteDatabase('hushscribe')
        r.onsuccess = r.onerror = r.onblocked = () => res()
      }),
  )
  await page.evaluate(() => {
    localStorage.setItem('hushscribe.tier', 'fast')
    localStorage.setItem('hushscribe.language', 'en')
    localStorage.setItem('hushscribe.task', 'transcribe')
    localStorage.setItem('hushscribe.vocabulary', 'Hushscribe, The Quiet Desk')
  })
  await page.reload()
  const fresh = page.locator('button.new')
  if (await fresh.isEnabled().catch(() => false)) await fresh.click()
  await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })
  await mkdir(out, { recursive: true })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: join(out, 'start.png') })
  log('start screen')

  await page.setInputFiles('.dropzone input[type=file]', video)
  await page.locator('.status.ok, .status.error').first().waitFor({ timeout: 15 * 60_000 })
  if (await page.locator('.status.error').count()) throw new Error(await page.locator('.status.error').innerText())
  log('transcribed')

  const tab = (name) => page.getByRole('tab', { name }).click()
  await tab('Speakers')
  await page.getByRole('button', { name: 'Find speakers' }).click()
  await page.locator('.speakers-panel', { hasText: /Found \d+ speaker/ }).waitFor({ timeout: 10 * 60_000 })
  const names = page.locator('.spk-list input')
  await names.nth(0).fill('Maya')
  if ((await names.count()) > 1) await names.nth(1).fill('Daniel')
  log(`speakers: ${await names.count()}`)

  await tab('Captions')
  await page.locator('.preset button', { hasText: 'Bold creator' }).click()
  await page.getByLabel('Colour by speaker').check()
  await page.getByLabel('Speaker names').check()
  // Reopen the project so the "Transcript ready" card gives way to the inspector under the player.
  await page.waitForTimeout(1000)
  await page.reload()
  await page.locator('.p-open').first().click()
  await page.locator('.seg [contenteditable]').first().waitFor()
  await page.locator('.captions-panel').waitFor()

  // Park the player on Daniel's second answer so a coloured, named caption shows.
  const at = await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('hushscribe', 1)
        r.onsuccess = () => {
          const all = r.result.transaction('projects').objectStore('projects').getAll()
          all.onsuccess = () => {
            const p = all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]
            const line = p.segments.find((s) => /graphics card/i.test(s.text)) ?? p.segments[Math.floor(p.segments.length / 2)]
            res(line.start + 0.9)
          }
        }
      }),
  )
  await page.evaluate((t) => {
    const v = document.querySelector('video')
    v.currentTime = t
  }, at)
  await page.waitForTimeout(800)
  // Ticking options scrolled the side column; show the video and the top of the transcript.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(300)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: join(out, 'app-light.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, 'app-dark.png') })
  await page.locator('.stage-wrap').screenshot({ path: join(out, 'captions-stage.png') })
  // The panels are taller than their scrolling column; give them room so the shot isn't cropped.
  await page.setViewportSize({ width: 1440, height: 2400 })
  await page.waitForTimeout(300)
  await page.locator('.captions-panel').screenshot({ path: join(out, 'captions-panel.png') })
  await tab('Speakers')
  await page.waitForTimeout(300)
  await page.locator('.speakers-panel').screenshot({ path: join(out, 'speakers-panel.png') })
  await tab('Captions')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: 'light' })
  log('editor screenshots')

  // ── 5. Captions GIF, drawn by the app's own renderer ────────────────────
  const gifB64 = await page.evaluate(async () => {
    const { drawCaption } = await import('/src/lib/captions.ts')
    const { buildCues, cueAt } = await import('/src/lib/cues.ts')
    const { withDefaults } = await import('/src/lib/captionStyle.ts')
    const { loadFont } = await import('/src/lib/fonts.ts')
    const { activeSpeakers } = await import('/src/lib/speakers.ts')
    const { GIFEncoder, quantize, applyPalette } = await import('/node_modules/gifenc/dist/gifenc.esm.js')
    const p = await new Promise((res) => {
      const r = indexedDB.open('hushscribe', 1)
      r.onsuccess = () => {
        const all = r.result.transaction('projects').objectStore('projects').getAll()
        all.onsuccess = () => res(all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0])
      }
    })
    const { style } = withDefaults(p.captions)
    const speakers = activeSpeakers(p.speakers, p.segments)
    const cues = buildCues(p.segments, style.wordsPerCaption, { speakers, colors: style.speakerColors, names: style.speakerNames })
    await loadFont(style, p.segments.map((s) => s.text).join(' ') + speakers.map((s) => s.name).join(' '))
    const v = document.createElement('video')
    v.muted = true
    v.src = URL.createObjectURL(p.media)
    await new Promise((r) => (v.onloadeddata = r))
    const W = 324
    const H = 576
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d', { willReadFrequently: true })
    // From the question before the speaker change to the end of the answer.
    const first = p.segments.find((s) => /without a server/i.test(s.text)) ?? p.segments[0]
    const last = p.segments.find((s) => /graphics card/i.test(s.text)) ?? p.segments.at(-1)
    const FPS = 10
    const frames = []
    for (let t = first.start - 0.2; t <= last.end + 0.3; t += 1 / FPS) {
      v.currentTime = t
      await new Promise((r) => (v.onseeked = r))
      ctx.drawImage(v, 0, 0, W, H)
      drawCaption(ctx, cueAt(cues, t), t, style, W, H)
      frames.push(ctx.getImageData(0, 0, W, H).data)
    }
    // One palette for every frame keeps colours steady and the file small.
    const sample = new Uint8Array(W * H * 4)
    const step = Math.max(1, Math.floor(frames.length / 8))
    for (let i = 0; i < sample.length; i += 4) {
      const f = frames[((i / 4) % 8) * step] ?? frames[0]
      sample.set(f.subarray(i, i + 4), i)
    }
    const palette = quantize(sample, 256)
    const gif = GIFEncoder()
    for (const f of frames) gif.writeFrame(applyPalette(f, palette), W, H, { palette, delay: 1000 / FPS })
    gif.finish()
    const bytes = gif.bytes()
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  })
  await writeFile(join(out, 'captions.gif'), Buffer.from(gifB64, 'base64'))
  log('captions GIF')

  // ── 6. Landing page ─────────────────────────────────────────────────────
  await page.setViewportSize({ width: 1280, height: 800 })
  // The hero fades in; let it settle before each shot.
  await page.goto(`${BASE}/`)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: join(out, 'landing-light.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, 'landing-dark.png') })
  log(`done: ${out}`)
} finally {
  await context.close()
  await server.close()
}
