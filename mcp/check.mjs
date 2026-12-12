import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, symlink, copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const client = new Client({ name: 'hushscribe-check', version: '1' })
const path = relative => fileURLToPath(new URL(relative, import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'hushscribe-mcp-'))
const root = join(temp, 'media')
const transport = new StdioClientTransport({
  command: process.env.HUSHSCRIBE_BIN || process.execPath,
  args: process.env.HUSHSCRIBE_BIN ? [root] : [path('./dist/server.mjs'), root],
  env: { HUSHSCRIBE_FFMPEG: process.env.HUSHSCRIBE_FFMPEG ?? '', HUSHSCRIBE_CACHE: process.env.HUSHSCRIBE_CACHE ?? '' },
})
try {
  await mkdir(root)
  await copyFile(path('../e2e/fixtures/offline-check.wav'), join(root, 'offline-check.wav'))
  await copyFile(path('../e2e/fixtures/offline-check.wav'), join(temp, 'outside.wav'))
  await symlink(join(temp, 'outside.wav'), join(root, 'link.wav'))
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.ok(tools.some(t => t.name === 'export_srt'))
  const exportSrt = segments => client.callTool({ name: 'export_srt', arguments: { segments } })
  const cue = { start: 1.25, end: 3, text: 'Hello, world!' }
  const result = await exportSrt([cue])
  assert.equal(result.content[0].text, '1\n00:00:01,250 --> 00:00:03,000\nHello, world!\n')
  assert.equal((await exportSrt([{ ...cue, end: 1 }])).isError, true)
  assert.ok(tools.some(t => t.name === 'transcribe'))
  assert.ok(tools.some(t => t.name === 'find_speakers'))
  assert.match((await exportSrt([{ ...cue, speaker: 'S1' }])).content[0].text, /S1: Hello/)
  const transcribe = file => client.callTool({ name: 'transcribe', arguments: { file } })
  for (const name of ['../outside.wav', join(temp, 'outside.wav'), 'link.wav', 'file.txt']) {
    const denied = await transcribe(name)
    assert.equal(denied.isError, true)
    assert.match(denied.content[0].text, /allowed directory/)
  }
  if (process.argv.includes('--model')) {
    const result = await transcribe('offline-check.wav')
    assert.ok(!result.isError, result.content[0].text)
    const { segments } = result.structuredContent
    assert.match((await exportSrt(segments)).content[0].text, /network/i)
  }
  if (process.argv.includes('--speakers')) {
    const result = await client.callTool({ name: 'find_speakers', arguments: {
      file: 'offline-check.wav', segments: [{ ...cue, start: 0, end: 5 }],
    } })
    assert.ok(!result.isError, result.content[0].text)
    assert.equal(result.structuredContent.speakers, 1)
    assert.equal(result.structuredContent.segments[0].speaker, 'S1')
  }
  if (process.argv.includes('--media')) {
    const ffmpeg = process.env.HUSHSCRIBE_FFMPEG
    assert.ok(ffmpeg)
    const file = 'test video.mp4'
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x180:d=6',
      '-i', join(root, 'offline-check.wav'), '-c:v', 'libx264', '-c:a', 'aac', join(root, file)])
    const decoded = await transcribe(file)
    assert.ok(!decoded.isError, decoded.content[0].text)
    assert.match(decoded.content[0].text, /network/i)
    assert.equal(tools.find(t => t.name === 'burn_captions').annotations.readOnlyHint, false)
    const rendered = await client.callTool({ name: 'burn_captions', arguments: { file, segments: [cue] } })
    assert.ok(!rendered.isError, rendered.content[0].text)
    const output = rendered.structuredContent.file
    assert.match(output, /^captioned-[a-f0-9-]+\.mp4$/)
    const visible = (name, time) => execFileSync(ffmpeg, ['-v', 'error', '-ss', time, '-i', join(root, name),
      '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1']).some(pixel => pixel > 100)
    assert.equal(visible(file, '2'), false)
    assert.equal(visible(output, '0.5'), false)
    assert.equal(visible(output, '2'), true)
    assert.match((await transcribe(output)).content[0].text, /network/i)
  }
  console.log('MCP checks passed')
} finally {
  await client.close()
  await rm(temp, { recursive: true, force: true })
}
