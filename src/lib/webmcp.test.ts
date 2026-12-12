import { expect, it, vi } from 'vitest'
import { registerTools, type ModelContext } from './webmcp'

async function setup() {
  const session = new AbortController()
  const review = vi.fn(async () => 'Approved.')
  const tools = new Map<string, Parameters<ModelContext['registerTool']>[0]>()
  await registerTools({ registerTool(t, { signal }) {
    tools.set(t.name, t)
    signal.addEventListener('abort', () => tools.delete(t.name))
  } }, session, review)
  return { session, tools, review }
}

it('validates requests before asking for approval', async () => {
  const { tools, review } = await setup()
  const rename = tools.get('rename_speaker')!
  for (const speaker of [0, 1.5, '1']) await rename.execute({ speaker, name: 'Alex' })
  for (const name of [' ', 'A\nB', 'A\u202eB', 'x'.repeat(81)]) await rename.execute({ speaker: 1, name })
  await tools.get('export_subtitles')!.execute({ format: 'json' })
  await tools.get('resume_transcription')!.execute({ file: 'other.wav' })
  expect(review).not.toHaveBeenCalled()
  await rename.execute({ speaker: 2, name: ' Alex ' })
  expect(review).toHaveBeenCalledWith({ kind: 'rename', speaker: 2, name: 'Alex' }, expect.any(AbortSignal))
})

it('revokes old tools and respects browser cancellation', async () => {
  const { tools, session, review } = await setup()
  const resume = tools.get('resume_transcription')!
  await resume.execute({}, { signal: AbortSignal.abort() })
  session.abort()
  expect(tools.size).toBe(0)
  await resume.execute({})
  expect(review).not.toHaveBeenCalled()
})

it('removes partial registrations on browser errors', async () => {
  const session = new AbortController()
  const registerTool = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('duplicate'))
  await expect(registerTools({ registerTool }, session, vi.fn())).rejects.toThrow('duplicate')
  expect(session.signal.aborted).toBe(true)
})
