/** WebMCP is optional. Keep project data out of schemas, errors and tool results. */
interface BrowserTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute: (input: unknown, options?: { signal?: AbortSignal }) => Promise<string>
}

export interface ModelContext {
  registerTool(tool: BrowserTool, options: { signal: AbortSignal }): Promise<void> | void
}

export function browserContext(): ModelContext | undefined {
  if (window.top !== window) return
  const context = (document as Document & { modelContext?: ModelContext }).modelContext
  return typeof context?.registerTool === 'function' ? context : undefined
}

export type Request =
  | { kind: 'resume' }
  | { kind: 'export'; format: 'srt' | 'vtt' }
  | { kind: 'rename'; speaker: number; name: string }

type Review = (request: Request, signal: AbortSignal) => Promise<string>

export async function registerTools(context: ModelContext, session: AbortController, review: Review) {
  function tool(name: string, description: string, properties: Record<string, unknown>, parse: (args: Record<string, unknown>) => Request | undefined): BrowserTool {
    return {
      name, description,
      inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
      async execute(input, options) {
        const signal = options?.signal ? AbortSignal.any([session.signal, options.signal]) : session.signal
        if (signal.aborted) return 'Cancelled.'
        if (!input || typeof input !== 'object' || Array.isArray(input)) return 'Invalid arguments.'
        const args = input as Record<string, unknown>
        if (Object.keys(args).some(key => !Object.hasOwn(properties, key))) return 'Invalid arguments.'
        const request = parse(args)
        return request ? review(request, signal) : 'Invalid arguments.'
      },
    }
  }

  const tools = [
    tool('resume_transcription', 'Ask to resume an unfinished transcription in the open project.', {}, () => ({ kind: 'resume' })),
    tool('export_subtitles', 'Ask to save subtitles locally using the current export settings.', {
      format: { type: 'string', enum: ['srt', 'vtt'] },
    }, ({ format }) => format === 'srt' || format === 'vtt' ? { kind: 'export', format } : undefined),
    tool('rename_speaker', 'Ask to rename a speaker by their original number in the open project.', {
      speaker: { type: 'integer', minimum: 1 },
      name: { type: 'string', minLength: 1, maxLength: 80 },
    }, ({ speaker, name }) => {
      if (typeof speaker !== 'number' || !Number.isSafeInteger(speaker) || speaker < 1) return
      if (typeof name !== 'string' || !name.trim() || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)) return
      return { kind: 'rename', speaker, name: name.trim() }
    }),
  ]
  try {
    for (const t of tools) {
      session.signal.throwIfAborted()
      await context.registerTool(t, { signal: session.signal })
    }
  } catch (error) {
    session.abort()
    throw error
  }
}
