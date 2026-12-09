// Summary and chapters check, run against the production build in Google Chrome.
//
// Writes a 10-minute, three-topic transcript (cooking, football, space) straight
// into the app's database, then summarizes it three ways:
// 1. keywords: no summary model at all, so chapters get keyword titles;
// 2. browser: a stand-in for Chrome's Summarizer API;
// 3. local: the real Qwen2.5 0.5B model on WebGPU (downloads ~790 MB once).
// Each run must cut the chapters where the topic changes (3:20 and 6:40).
// Also checks copying YouTube chapters, renaming one, and that it all survives a reload.
//
// Usage: npm run test:summary   (HEADED=1 to watch). Shares e2e/.profile with
// the other tests, so models download once.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const profile = fileURLToPath(new URL('./.profile', import.meta.url))
const clip = readFileSync(new URL('./fixtures/offline-check.wav', import.meta.url)).toString('base64')
const PORT = 4185
const BASE = `http://localhost:${PORT}`
const MODEL_TIMEOUT = 15 * 60_000
const NAME = 'Three topics (summary test).wav'

const log = (...a) => console.log('·', ...a)

const TOPICS = [
  [
    'Bring a large pot of salted water to a rolling boil before adding the pasta.',
    'Fresh tomatoes, garlic and basil make the simplest sauce.',
    'Fry the garlic gently in olive oil until it turns golden.',
    'Stir the spaghetti so it does not stick to the bottom of the pot.',
    'Taste the sauce and add a pinch of salt and black pepper.',
    'Save a cup of the starchy cooking water for the sauce.',
    'Drain the pasta when it is still a little firm in the middle.',
    'Toss everything together in the pan over a low heat.',
    'Grate some parmesan cheese over the plate before serving.',
    'A splash of the pasta water makes the sauce silky.',
  ],
  [
    'The striker scored twice in the first half of the match.',
    'Our goalkeeper made a brilliant save from the penalty spot.',
    'The coach changed the formation after the second goal.',
    'Fans in the stadium sang for the whole ninety minutes.',
    'The referee showed a yellow card for a late tackle.',
    'Their defence struggled with fast wingers on the counterattack.',
    'The midfielder hit the crossbar from outside the box.',
    'Extra time began with both teams level at two goals each.',
    'The league table is very close at the top this season.',
    'A corner kick led to the winning header in the final minute.',
  ],
  [
    'The new space telescope can see galaxies billions of light years away.',
    'Its mirror unfolded in orbit after the rocket launch.',
    'Astronomers measured the light from a distant exoplanet atmosphere.',
    'The telescope observes in infrared, which passes through cosmic dust.',
    'Scientists found water vapour around a planet orbiting another star.',
    'Images of the nebula show stars forming inside clouds of gas.',
    'The spacecraft orbits the sun a million miles from Earth.',
    'Early galaxies formed much faster than astronomers expected.',
    'A solar shield keeps the instruments extremely cold.',
    'The mission will study black holes at the centre of galaxies.',
  ],
]

/** 40 lines per topic, 5 seconds each: 600 seconds, topics changing at 200 s and 400 s. */
function transcript() {
  const segments = []
  TOPICS.forEach((sentences, k) => {
    for (let i = 0; i < 40; i++) {
      const n = k * 40 + i
      segments.push({ id: `t${n}`, start: n * 5, end: n * 5 + 4.6, text: sentences[i % sentences.length] })
    }
  })
  return segments
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const near = (label, want, tolerance = 30) => {
  const [m, s] = label.split(':').map(Number)
  return Math.abs(m * 60 + s - want) <= tolerance
}

const server = await preview({ root, logLevel: 'warn', preview: { port: PORT, strictPort: true } })
const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: !process.env.HEADED, viewport: { width: 1280, height: 900 } })
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
let failed = false
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.addInitScript(() => {
    localStorage.setItem('hushscribe.tier', 'fast')
    const engine = sessionStorage.getItem('engine') ?? 'keywords'
    if (engine !== 'local' && engine !== 'browser') Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined })
    if (engine !== 'browser') {
      Object.defineProperty(globalThis, 'Summarizer', { configurable: true, value: undefined })
      return
    }
    Object.defineProperty(globalThis, 'Summarizer', {
      configurable: true,
      value: {
        availability: async () => 'available',
        create: async ({ type, length }) => ({
          inputQuota: 4000,
          summarize: async (text) =>
            type === 'headline' ? `Headline ${text.slice(0, 12)}` : type === 'key-points' ? '- Point one\n- Point two' : `TLDR ${length} (${text.length} chars)`,
          destroy: () => {},
        }),
      },
    })
  })

  await page.goto(`${BASE}/robots.txt`)
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) if (k.startsWith('hushscribe-s')) await caches.delete(k)
  })
  await page.goto(`${BASE}/app/`)
  await page.locator('.dropzone, .workspace').first().waitFor({ timeout: 60_000 })

  log('writing a 10-minute, three-topic transcript into the database')
  await page.evaluate(
    async ({ b64, segments, name }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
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
      const store = tx.objectStore('projects')
      for (const p of all) if (p.name === name) store.delete(p.id)
      store.put({
        id: 'summary-test',
        name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        mediaType: 'audio/wav',
        media: new Blob([bytes], { type: 'audio/wav' }),
        duration: 600,
        language: 'en',
        tier: 'fast',
        task: 'transcribe',
        segments,
        processedSeconds: 600,
        complete: true,
      })
      await new Promise((res) => (tx.oncomplete = res))
    },
    { b64: clip, segments: transcript(), name: NAME },
  )

  /** Reload with an engine, open the test project and its Summary tab. */
  async function open(engine) {
    await page.evaluate((e) => sessionStorage.setItem('engine', e), engine)
    await page.reload()
    await page.locator('.p-open', { hasText: NAME }).first().click()
    await page.locator('.p-title', { hasText: NAME }).waitFor()
    await page.getByRole('tab', { name: 'Summary' }).click()
  }

  async function run(engine) {
    await open(engine)
    await page.locator('.summary-panel .hint').first().waitFor()
    log(`${engine}: ${await page.locator('.summary-panel .hint').first().innerText()}`)
    await page.locator('.summary-panel').getByRole('button', { name: /^(Summarize|Summarize again)$/ }).click()
    await page.locator('.summary-panel .step-bar').waitFor()
    await page.locator('.summary-panel .step-bar').waitFor({ state: 'detached', timeout: MODEL_TIMEOUT })
    const error = await page.locator('.summary-panel .translate-error').allInnerTexts()
    assert.deepEqual(error, [], `${engine}: no error expected`)
    const times = await page.locator('.sum-chapters .ts').allInnerTexts()
    const titles = await page.locator('.sum-chapters input').evaluateAll((els) => els.map((e) => e.value))
    const tldr = await page.locator('.sum-tldr').allInnerTexts()
    const points = await page.locator('.sum-points li').allInnerTexts()
    log(`${engine} chapters: ${times.map((t, i) => `${t} ${titles[i]}`).join(' | ')}`)
    if (tldr.length) log(`${engine} summary: ${tldr[0]}`)
    if (points.length) log(`${engine} points: ${points.join(' / ')}`)
    assert.equal(times.length, 3, `${engine}: three chapters`)
    assert.equal(times[0], '0:00')
    assert.ok(near(times[1], 200) && near(times[2], 400), `${engine}: chapters should start near ${clock(200)} and ${clock(400)}, got ${times.join(', ')}`)
    assert.ok(titles.every((t) => t.trim()), `${engine}: every chapter has a title`)
    return { times, titles, tldr: tldr[0] ?? '', points }
  }

  // ── 1. Keyword titles ───────────────────────────────────────────────────
  const kw = await run('keywords')
  assert.equal(kw.tldr, '')
  assert.match(kw.titles[0], /pasta|sauce|garlic|pot|water/i)
  assert.match(kw.titles[1], /goal|match|striker|penalty|minute|coach/i)
  assert.match(kw.titles[2], /telescope|galax|star|planet|orbit/i)

  // Copy as YouTube chapters.
  await page.locator('.sum-block', { hasText: 'Chapters' }).getByRole('button', { name: 'Copy the chapters' }).click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(copied.split('\n')[0], `0:00 ${kw.titles[0]}`)
  assert.equal(copied.split('\n').length, 3)

  // ── 2. Browser summarizer (stand-in) ────────────────────────────────────
  const br = await run('browser')
  assert.match(br.tldr, /^TLDR medium/)
  assert.deepEqual(br.points, ['Point one', 'Point two'])
  assert.ok(br.titles.every((t) => t.startsWith('Headline TLDR short')), 'titles come from the headline summarizer')

  // ── 3. Local model ──────────────────────────────────────────────────────
  const local = await run('local')
  // A real model must write about the topics, not echo the prompt or babble.
  const topics = /pasta|cook|sauce|football|match|goal|striker|telescope|space|galax|astronom/i
  assert.match(local.tldr, topics, 'the summary should be about the recording')
  assert.ok(local.points.length >= 2 && local.points.filter((p) => topics.test(p)).length >= 2, 'key points should be about the recording')
  for (const t of local.titles) {
    assert.ok(t.split(/\s+/).length <= 8 && !/summary|title|transcript/i.test(t), `"${t}" should be a short chapter title`)
  }
  assert.match(local.titles[0], /pasta|cook|sauce|garlic|recipe|spaghetti|food/i)
  assert.match(local.titles[1], /football|match|goal|soccer|striker|game|team/i)
  assert.match(local.titles[2], /telescope|space|galax|star|astronom|planet|cosmic|universe/i)

  // Rename a chapter, reload, and check it was saved.
  await page.locator('.sum-chapters input').nth(1).fill('The big match')
  await page.waitForTimeout(800)
  await open('local')
  assert.equal(await page.locator('.sum-chapters input').nth(1).inputValue(), 'The big match')
  assert.equal(await page.locator('.sum-tldr').innerText(), local.tldr)

  console.log('\nPASS: chapters land on the topic changes, and summaries are written with each engine.')
} catch (err) {
  failed = true
  console.error('\nFAIL:', err instanceof Error ? err.message : err)
  await context.pages()[0]?.screenshot({ path: fileURLToPath(new URL('./summary-fail.png', import.meta.url)) }).catch(() => {})
} finally {
  await context.close()
  await server.close().catch(() => {})
}
process.exit(failed ? 1 : 0)
