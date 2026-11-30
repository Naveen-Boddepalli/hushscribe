# Hushscribe

Free, private transcription and subtitles that run entirely in your browser. Drop in audio or video, get a timestamped transcript you can edit, and export SRT, VTT or TXT. Nothing is uploaded.

See [plan.md](plan.md) for the product plan, milestones and current measurements.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (export formats, chunking, segment cleanup)
npm run build      # production build in dist/
npx vite preview   # serve the build (registers the offline service worker)
```

Chrome or Edge on desktop gives the fast WebGPU path. Other browsers fall back to WASM on the CPU.

## How it works

- `src/lib/audio.ts`: decode any file the browser can read into 16 kHz mono samples
- `src/lib/chunk.ts`: split into ≤28 s chunks at quiet points, skip silence
- `src/workers/asr.worker.ts`: Transformers.js Whisper pipeline (WebGPU or WASM), language detection, streams segments back
- `src/lib/models.ts`: model tiers and the per-device auto-pick
- `src/lib/db.ts`: projects (media + transcript) in IndexedDB
- `src/lib/export.ts`: SRT / VTT / TXT
- `public/sw.js`: offline app shell; models are cached by Transformers.js

The page is served cross-origin isolated (COOP/COEP) so multithreaded WASM works. Any third-party asset must send CORS or CORP headers.
