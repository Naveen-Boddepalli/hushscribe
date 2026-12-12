#!/usr/bin/env node
import { realpath, stat } from 'node:fs/promises'
import { burnCaptions } from './captions.mjs'
import { ffmpeg } from './media.mjs'
import { loadSpeakers, findSpeakers } from './speakers.mjs'
import { transcribe, prepareModel } from './transcribe.mjs'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { toSrt } from '../src/lib/export.ts'
import { DEFAULT_RULES } from '../src/lib/types.ts'

// Keep stdout exclusively for JSON-RPC, including during inference.
console.log = console.error
if (process.argv[2] === '--prepare-speakers') {
  const { seg, emb } = await loadSpeakers(true)
  await Promise.all([seg.dispose(), emb.dispose()])
  process.exit(0)
}
if (process.argv[2] === '--prepare-model') {
  await prepareModel()
  process.exit(0)
}

const server = new McpServer({ name: 'hushscribe-mcp', version: '0.1.0' })
const cue = z.object({
  start: z.number().nonnegative(),
  end: z.number().positive(),
  speaker: z.string().max(80).optional(),
  text: z.string().trim().min(1),
}).refine(s => s.end > s.start, 'Each cue must end after it starts.')

server.registerTool('export_srt', {
  description: 'Format timed transcript segments (seconds) as SRT subtitle text. No file is written.',
  inputSchema: { segments: z.array(cue).min(1) },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ segments }) => ({
  content: [{ type: 'text', text: toSrt(segments, DEFAULT_RULES, [...new Set(segments.map(s => s.speaker).filter(Boolean))].map(id => ({ id, name: id }))) }],
}))

// Without an explicit directory the client can only format supplied text.
if (process.argv[2]) {
  const root = await realpath(process.argv[2])
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a media directory.')
  let busy = false
  const file = z.string().min(1).describe('Path relative to the allowed media directory')
  function mediaTool(name, description, inputSchema, run, readOnlyHint = true) {
    server.registerTool(name, {
      description, inputSchema, annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false },
    }, async (args, { signal }) => {
      if (busy) return { isError: true, content: [{ type: 'text', text: 'A media job is already running.' }] }
      busy = true
      try {
        const result = await run(root, args, signal)
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
      } finally {
        busy = false
      }
    })
  }
  mediaTool('transcribe', 'Transcribe English offline with estimated times in seconds. ' + (ffmpeg ? 'Audio and video files supported.' : 'PCM WAV only.'),
    { file }, async (root, { file }, signal) => ({ segments: await transcribe(root, file, signal) }))
  if (ffmpeg) {
    mediaTool('burn_captions', 'Render timed segments into a new captioned MP4 in the allowed folder. Returns its filename.',
      { file, segments: z.array(cue).min(1) }, burnCaptions, false)
  }
  mediaTool('find_speakers', 'Label timed transcript segments by voice using local pyannote and WeSpeaker models.',
    { file, segments: z.array(cue).min(1), speakers: z.number().int().min(1).max(6).optional() }, findSpeakers)
}

await server.connect(new StdioServerTransport())
