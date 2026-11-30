// Copies the ONNX Runtime WASM files into public/ort so the app never
// fetches code from a third-party CDN (privacy + offline support).
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ortDist = fileURLToPath(new URL('../node_modules/onnxruntime-web/dist/', import.meta.url))
const out = new URL('../public/ort/', import.meta.url)
mkdirSync(out, { recursive: true })
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  copyFileSync(join(ortDist, f), new URL(f, out))
}
console.log('Copied ONNX Runtime WASM to public/ort')
