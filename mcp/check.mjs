import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const client = new Client({ name: 'hushscribe-check', version: '1' })
const path = relative => fileURLToPath(new URL(relative, import.meta.url))
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path('./dist/server.mjs')],
})
try {
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.ok(tools.some(t => t.name === 'export_srt'))
  const exportSrt = segments => client.callTool({ name: 'export_srt', arguments: { segments } })
  const cue = { start: 1.25, end: 3, text: 'Hello, world!' }
  const result = await exportSrt([cue])
  assert.equal(result.content[0].text, '1\n00:00:01,250 --> 00:00:03,000\nHello, world!\n')
  assert.equal((await exportSrt([{ ...cue, end: 1 }])).isError, true)
  console.log('MCP checks passed')
} finally {
  await client.close()
}
