import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { toAss } from '../src/lib/ass.ts'
import { DEFAULT_STYLE } from '../src/lib/captionStyle.ts'
import { convert, mediaPath } from './media.mjs'

export async function burnCaptions(root, { file, segments }, signal) {
  const input = await mediaPath(root, file, true)
  const dir = await mkdtemp(join(tmpdir(), 'hushscribe-render-'))
  try {
    // Keep the filter expression constant. Cue text is escaped by the shared ASS formatter.
    const lines = segments.map(({ start, end, text }) => ({ start, end, text: text.replace(/[\r\n]+/g, ' ') }))
    await writeFile(join(dir, 'captions.ass'), toAss(lines, DEFAULT_STYLE))
    await convert(input, [
      '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'ass=captions.ass,pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', 'output.mp4',
    ], signal, dir)
    signal.throwIfAborted()
    const output = 'captioned-' + randomUUID() + '.mp4'
    await copyFile(join(dir, 'output.mp4'), join(root, output), constants.COPYFILE_EXCL)
    return { file: output }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
