# Hushscribe

Free, private transcription and subtitles that run entirely in your browser. Drop in audio or video, get a timestamped transcript you can edit, and export SRT, VTT or TXT. Nothing is uploaded.

See [plan.md](plan.md) for the product plan, milestones and current measurements.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (export, VAD chunking, words, edits, subtitle rules, find)
npm run build      # production build in dist/
npx vite preview   # serve the build (registers the offline service worker)
```

Chrome or Edge on desktop gives the fast WebGPU path. Other browsers fall back to WASM on the CPU.

## How it works

- `src/lib/audio.ts`: decode any file the browser can read into 16 kHz mono samples
- `src/workers/vad.ts` + `src/lib/vad.ts`: Silero VAD finds speech, which is grouped into ≤28 s chunks; silence is skipped
- `src/lib/chunk.ts`: energy-based fallback chunker if the VAD model can't load
- `src/workers/asr.worker.ts`: Transformers.js Whisper pipeline (WebGPU or WASM), language detection, streams segments back
- `src/lib/models.ts`: model tiers and the per-device auto-pick
- `src/lib/db.ts`: projects (media + transcript) in IndexedDB
- `src/lib/words.ts`: word timestamps → subtitle-sized lines; keeps word timings in step with edits
- `src/lib/edit.ts`: split, join, delete, retime, move, and the undo history
- `src/lib/rules.ts` + `src/lib/wrap.ts`: subtitle rules (line length, lines, duration, reading speed), checks and fixes
- `src/components/Timeline.tsx` + `src/lib/peaks.ts`: waveform timeline with draggable lines
- `src/lib/find.ts` + `src/components/FindBar.tsx`, `useKaraoke.ts`: find/replace and spoken-word highlight
- `src/lib/export.ts`: SRT / VTT / TXT (lines wrapped to the subtitle rules)
- `src/lib/burn.ts` + `src/lib/captions.ts`: burned-in captions, re-encoded with WebCodecs via Mediabunny (beta, video projects only)
- `public/sw.js`: offline app shell; models are cached by Transformers.js

The page is served cross-origin isolated (COOP/COEP) so multithreaded WASM works. Any third-party asset must send CORS or CORP headers.
