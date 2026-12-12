// Exercise the folder queue, persistence and transcript tools without model downloads.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ logLevel: 'warn', preview: { port: 4195, strictPort: true } })
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const clip = await readFile(new URL('./fixtures/offline-check.wav', import.meta.url))
  await page.addInitScript(base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    window.showDirectoryPicker = async () => ({
      async *values() {
        yield { kind: 'directory' }
        for (const name of ['10.wav', 'notes.txt', '2.wav']) {
          yield { kind: 'file', getFile: async () => new File([bytes], name) }
        }
      },
    })
    const Worker = window.Worker
    window.Worker = class {
      constructor(url, options) {
        if (!String(url).includes('asr.worker')) return new Worker(url, options)
      }
      postMessage({ type, jobId }) {
        const send = data => this.onmessage({ data: { jobId, ...data } })
        if (type === 'load') return send({ type: 'ready', loadMs: 1 })
        if (type !== 'transcribe') return
        send({ type: 'chunks', method: 'energy', speechSeconds: 4, vadMs: 0 })
        send({ type: 'language', code: 'en' })
        const words = ['Um.', ' I’ll', ' send', ' notes.'].map((text, i) => ({ start: i, end: i + 1, text }))
        send({ type: 'segments', audioDone: 5, segments: [{ id: 's', start: 0, end: 4, text: 'Um. I’ll send notes.', words }] })
        const finish = () => send({ type: 'done', cancelled: false })
        if (window.holdJob) window.finishJob = finish
        else finish()
      }
    }
  }, clip.toString('base64'))
  await page.goto('http://localhost:4195/app/')
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Choose folder').click()
  await page.getByText('2 media files').click()
  assert.deepEqual(await page.locator('.folder-files li').allTextContents(), ['2.wav', '10.wav'])
  await button('Transcribe folder').click()
  await page.waitForFunction(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('hushscribe')
      request.onsuccess = () => resolve(request.result)
    })
    const all = db.transaction('projects').objectStore('projects').getAll()
    db.close()
    return new Promise(resolve => {
      all.onsuccess = () => resolve(all.result.length === 2 && all.result.every(p => p.complete && p.segments.length === 1))
    })
  })
  await button('Cut 1 filler').click()
  await page.locator('.cut-summary').waitFor()
  await button('Undo').click()
  await button('Cut 1 filler').waitFor()
  await page.getByText('Summary', { exact: true }).first().click()
  await page.getByText('Possible action items').waitFor()
  assert.equal(await page.locator('.sum-chapters span').first().textContent(), 'I’ll send notes.')
  await page.locator('button.new').click()
  await page.evaluate(() => { window.holdJob = true })
  await button('Choose folder').click()
  await button('Transcribe folder').click()
  await page.waitForFunction(() => !!window.finishJob)
  await button('Clear queue (1)').click()
  await page.evaluate(() => window.finishJob())
  await page.locator('.status.ok').waitFor()
  assert.equal(await page.locator('.cut-summary').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Folder import, saved transcripts, filler cuts, undo and action items passed')
} finally {
  await browser?.close()
  await server.close()
}
