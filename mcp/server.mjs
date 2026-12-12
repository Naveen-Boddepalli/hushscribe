#!/usr/bin/env node
import { realpath, stat } from 'node:fs/promises'
import { transcribe, prepareModel } from './transcribe.mjs'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { toSrt } from '../src/lib/export.ts'
import { DEFAULT_RULES } from '../src/lib/types.ts'

// Keep stdout exclusively for JSON-RPC, including during inference.
console.log = console.error
if (process.argv[2] === '--prepare-model') {
  await prepareModel()
  process.exit(0)
}

const server = new McpServer({ name: 'hushscribe-mcp', version: '0.1.0' })
const cue = z.object({
  start: z.number().nonnegative(),
  end: z.number().positive(),
  text: z.string().trim().min(1),
}).refine(s => s.end > s.start, 'Each cue must end after it starts.')

server.registerTool('export_srt', {
  description: 'Format timed transcript segments (seconds) as SRT subtitle text. No file is written.',
  inputSchema: { segments: z.array(cue).min(1) },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ segments }) => ({
  content: [{ type: 'text', text: toSrt(segments, DEFAULT_RULES) }],
}))

// Without an explicit directory the client can only format supplied text.
if (process.argv[2]) {
  const root = await realpath(process.argv[2])
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a media directory.')
  let busy = false
  server.registerTool('transcribe', {
    description: 'Transcribe an English PCM WAV inside the allowed folder offline. Returns JSON segments with estimated times in seconds for export_srt.',
    inputSchema: { file: z.string().min(1).describe('Path relative to the allowed media directory') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ file }, { signal }) => {
    if (busy) return { isError: true, content: [{ type: 'text', text: 'A transcription is already running.' }] }
    busy = true
    try {
      const segments = await transcribe(root, file, signal)
      return { content: [{ type: 'text', text: JSON.stringify({ segments }) }], structuredContent: { segments } }
    } finally {
      busy = false
    }
  })
}

await server.connect(new StdioServerTransport())
