// Accuracy and speed per model (plan §7): word error rate against reference
// transcripts, plus the real-time factor the app reports.
//
// Usage:
//   npm run bench -- <folder> [--tiers fast,balanced,best] [--language en]
//
// The folder holds audio or video files, each with a reference transcript of
// the same name ending in .txt (clip.mp3 + clip.txt). Files without one are
// skipped. Results print as a Markdown table and are saved to
// <folder>/bench-results.json. Runs the production build in Google Chrome and
// shares the offline test's browser profile, so models download once.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { wordErrorRate } from '../src/lib/wer.ts'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args.splice(i, 2)[1] : fallback
}
const tiers = option('tiers', 'fast,balanced,best').split(',')
const language = option('language', 'auto')
const folder = args[0] && resolve(args[0])
if (!folder) {
  console.error('Usage: npm run bench -- <folder> [--tiers fast,balanced,best] [--language en]')
  process.exit(2)
}

const MEDIA = new Set(['.mp3', '.m4a', '.wav', '.mp4', '.mov', '.webm', '.ogg', '.flac', '.aac', '.mkv'])
const names = await readdir(folder)
const clips = []
for (const name of names.sort()) {
  if (!MEDIA.has(extname(name).toLowerCase())) continue
  const ref = basename(name, extname(name)) + '.txt'
  if (names.includes(ref)) clips.push({ name, file: join(folder, name), reference: await readFile(join(folder, ref), 'utf8') })
}
if (!clips.length) {
  console.error(`No clips with a matching .txt reference in ${folder}`)
  process.exit(2)
}

const root = fileURLToPath(new URL('..', import.meta.url))
const PORT = 4177
const BASE = `http://localhost:${PORT}`
const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(fileURLToPath(new URL('./.profile', import.meta.url)), {
  channel: 'chrome',
  headless: !process.env.HEADED,
})
const page = context.pages()[0] ?? (await context.newPage())

// Always test the current build: drop an older service worker and app cache (models stay).
await page.goto(`${BASE}/robots.txt`)
await page.evaluate(async () => {
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
  for (const k of await caches.keys()) if (k.startsWith('hushscribe-shell-')) await caches.delete(k)
})

/**
 * The finished-job card → parts. It shows "11.4×" over "real time" in a stat tile and
 * "Fast (Whisper base) on WebGPU · …" below; older builds put it all on one line:
 * "4:39 of audio in 0:24 (11.4× real time) · Fast (Whisper base) on WebGPU".
 */
function parseStats(text) {
  const speed = text.match(/([\d.]+)×\)?\s*real time/)
  // The "<model> on <device>" part, wherever it sits among the " · "-separated pieces.
  const part = text
    .split(/\n| · /)
    .map((p) => p.trim().match(/^(.+) on (WebGPU|WASM)$/))
    .find(Boolean)
  return { speed: speed ? Number(speed[1]) : null, model: part?.[1] ?? '', device: part?.[2] ?? '' }
}

const results = []
try {
  for (const tier of tiers) {
    for (const clip of clips) {
      await page.goto(`${BASE}/app/`)
      await page.evaluate(
        ([t, lang]) => {
          localStorage.setItem('hushscribe.tier', t)
          localStorage.setItem('hushscribe.language', lang)
          localStorage.setItem('hushscribe.task', 'transcribe')
          localStorage.removeItem('hushscribe.vocabulary')
        },
        [tier, language],
      )
      await page.reload()
      await page.locator('.dropzone:not(.disabled)').waitFor({ timeout: 60_000 })
      await page.setInputFiles('.dropzone input[type=file]', clip.file)
      await page.locator('.status.ok, .status.error').first().waitFor({ timeout: 60 * 60_000 })
      if (await page.locator('.status.error').count()) {
        const message = await page.locator('.status.error').innerText()
        console.log(`${tier} · ${clip.name}: ${message}`)
        results.push({ tier, clip: clip.name, error: message })
        continue
      }
      const text = (await page.locator('.seg [contenteditable]').allTextContents()).join(' ')
      const stats = parseStats(await page.locator('.status.ok').innerText().catch(() => ''))
      const score = wordErrorRate(clip.reference, text)
      results.push({ tier, clip: clip.name, ...stats, ...score, text })
      console.log(`${tier} · ${clip.name}: WER ${(score.wer * 100).toFixed(1)}% · ${stats.speed ?? '?'}× on ${stats.device || '?'}`)
    }
  }
} finally {
  await context.close()
  await server.close()
}

const pct = (x) => `${(x * 100).toFixed(1)}%`
console.log('\n| Model | Clip | WER | Errors (sub / del / ins) | Speed |')
console.log('| --- | --- | --- | --- | --- |')
for (const r of results) {
  if (r.error) console.log(`| ${r.tier} | ${r.clip} | error | ${r.error} | |`)
  else console.log(`| ${r.model} | ${r.clip} | ${pct(r.wer)} | ${r.substitutions} / ${r.deletions} / ${r.insertions} of ${r.words} | ${r.speed}× ${r.device} |`)
}
// Overall WER per tier, weighted by reference length.
for (const tier of tiers) {
  const rs = results.filter((r) => r.tier === tier && !r.error)
  const words = rs.reduce((s, r) => s + r.words, 0)
  if (words) console.log(`\n${tier}: ${pct(rs.reduce((s, r) => s + r.wer * r.words, 0) / words)} WER over ${rs.length} clip(s), ${words} words`)
}
await writeFile(join(folder, 'bench-results.json'), JSON.stringify({ date: new Date().toISOString(), results }, null, 2))
