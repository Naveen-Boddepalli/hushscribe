import { execFile } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
export const ffmpeg = process.env.HUSHSCRIBE_FFMPEG
const video = ['.mp4', '.mov', '.webm', '.mkv']
const audio = ['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.flac']

export async function mediaPath(root, file, videoOnly = false) {
  const formats = videoOnly ? video : ffmpeg ? [...audio, ...video] : ['.wav']
  function check(path) {
    const name = relative(root, path)
    if (isAbsolute(name) || name === '..' || name.startsWith('..' + sep) || !formats.includes(extname(path).toLowerCase())) {
      throw new Error('Choose a supported media file inside the allowed directory: ' + formats.join(', '))
    }
  }
  const requested = resolve(root, file)
  check(requested)
  const path = await realpath(requested)
  check(path)
  if (!(await stat(path)).isFile()) throw new Error('Expected a regular media file.')
  return path
}

// Restrict demuxing to local media. In particular, never interpret a playlist as input.
export function convert(path, args, signal, cwd) {
  return run(ffmpeg, [
    '-nostdin', '-v', 'error', '-n', '-protocol_whitelist', 'file',
    '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,aac,ogg,flac,wav',
    '-i', path, ...args,
  ], { signal, cwd, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
}

export async function decode(path, signal) {
  const { stdout } = await convert(path, ['-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], signal)
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4)
}
