// Exercise the browser's real registration and execution APIs with a local fixture.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ logLevel: 'warn', preview: { port: 4196, strictPort: true } })
let browser
try {
  browser = await chromium.launch({ args: ['--enable-blink-features=WebMCP,WebMCPTesting'] })
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.addInitScript(() => {
    window.showSaveFilePicker = undefined
  })
  await page.goto('http://localhost:4196/app/')
  await page.locator('.dropzone').waitFor()
  const clip = await readFile(new URL('./fixtures/offline-check.wav', import.meta.url))
  await page.evaluate(async data => {
    const media = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'audio/wav' })
    const db = await new Promise(resolve => {
      const r = indexedDB.open('hushscribe')
      r.onsuccess = () => resolve(r.result)
    })
    const tx = db.transaction('projects', 'readwrite')
    for (const id of ['first', 'second']) {
      tx.objectStore('projects').put({
        id, name: id + '.wav', createdAt: 1, updatedAt: 1, media, mediaType: media.type,
        duration: 5.8, language: 'en', tier: 'fast', task: 'transcribe', complete: true, processedSeconds: 5.8,
        speakers: [{ id: 'S1', name: 'Speaker 1' }],
        segments: [{ id: 'line', text: 'Private words', start: 0, end: 2, speaker: 'S1' }],
      })
    }
    await new Promise(resolve => { tx.oncomplete = resolve })
    db.close()
  }, clip.toString('base64'))
  await page.reload()
  const open = name => page.locator('.p-open').filter({ hasText: name }).click()
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const names = () => page.evaluate(async () => (await document.modelContext.getTools()).map(t => t.name).sort())
  async function request(name, input) {
    await page.evaluate(async ({ name, input }) => {
      const context = document.modelContext
      const tool = (await context.getTools()).find(t => t.name === name)
      window.result = context.executeTool(tool, input).catch(err => String(err))
    }, { name, input })
    await page.getByRole('dialog', { name: 'Browser tool request' }).waitFor()
  }
  const result = () => page.evaluate(() => window.result)
  await open('first.wav')
  assert.deepEqual(await names(), [])
  await click('Enable browser tools')
  await page.getByText('Disable browser tools').waitFor()
  assert.deepEqual(await names(), ['export_subtitles', 'rename_speaker', 'resume_transcription'])
  await request('resume_transcription', {})
  await click('Decline')
  assert.match(JSON.stringify(await result()), /Cancelled/)
  await request('rename_speaker', { speaker: 1, name: 'Alex' })
  await click('Allow once')
  assert.match(JSON.stringify(await result()), /Speaker renamed/)
  await request('export_subtitles', { format: 'vtt' })
  const download = page.waitForEvent('download')
  await click('Allow once')
  const response = JSON.stringify(await result())
  assert.doesNotMatch(response, /Private words|Alex|first.wav/)
  assert.match(await readFile(await (await download).path(), 'utf8'), /<v Alex>Private words/)
  await click('Disable browser tools')
  assert.deepEqual(await names(), [])
  await click('Enable browser tools')
  await page.getByText('Disable browser tools').waitFor()
  await open('second.wav')
  await page.getByText('Enable browser tools').waitFor()
  assert.deepEqual(await names(), [])
  await page.addInitScript(() => Object.defineProperty(document, 'modelContext', { value: undefined }))
  await page.reload()
  await open('first.wav')
  await page.locator('.workspace').waitFor()
  assert.equal(await page.getByText('Enable browser tools').count(), 0)
  assert.deepEqual(errors, [])
  console.log('WebMCP registration, approval, local export and project isolation passed')
} finally {
  await browser?.close()
  await server.close()
}
