#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { toSrt } from '../src/lib/export.ts'
import { DEFAULT_RULES } from '../src/lib/types.ts'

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

await server.connect(new StdioServerTransport())
