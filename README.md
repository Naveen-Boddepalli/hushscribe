# Hushscribe

Free, private transcription and subtitles that run entirely in your browser. Drop in audio or video, get a timestamped transcript you can edit, and export SRT, VTT, TXT, DOCX, Markdown, JSON, styled ASS or an MP4 with captions burned in. Nothing is uploaded.

See [plan.md](plan.md) for the product plan, milestones and current measurements.

## Run it

```bash
npm install
npm run dev        # site at http://localhost:5173, app at /app/
npm test           # unit tests (export, VAD chunking, words, edits, subtitle rules, captions, speakers)
npm run build      # production build in dist/
npx vite preview   # serve the build (registers the offline service worker)
npm run test:e2e   # offline + privacy test in Google Chrome (downloads a ~200 MB model once)
npm run images     # re-render the PNG icons and share image from the logo
npm run bench -- <folder>  # word error rate + speed per model for clips with .txt references
```

The landing, search and language pages are plain HTML generated at build time from `site/content.ts` (see `site/plugin.ts`). The app itself is at `/app/`. Launch drafts live in `launch/`.

Chrome or Edge on desktop gives the fast WebGPU path. Other browsers fall back to WASM on the CPU.

## How it works

- `src/lib/audio.ts`: decode any file into 16 kHz mono samples, streamed with Mediabunny (WebCodecs) and resampled 30 s at a time; Web Audio fallback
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
- `src/lib/export.ts` + `src/lib/zip.ts`: SRT / VTT / TXT (lines wrapped to the subtitle rules), DOCX, Markdown and JSON
- `src/lib/vocabulary.ts`: custom words given to Whisper as a prompt to steer spelling
- `src/lib/wer.ts` + `e2e/bench.mjs`: word error rate and the per-model benchmark
- `src/lib/captions.ts`: the one caption renderer used by both the live preview (`CaptionStage`) and the MP4 export, so the export matches the preview
- `src/lib/captionStyle.ts` + `src/lib/cues.ts`: caption styles and presets; transcript lines cut into 1–5 word captions with the spoken word highlighted from word timings
- `src/lib/frame.ts`: crop or pad to 9:16, 1:1, 4:5 or 16:9 (black bars or blurred fill), capped at 1080p
- `src/lib/burn.ts`: MP4 export, re-encoded with WebCodecs via Mediabunny (H.264, audio copied through)
- `src/lib/ass.ts`: styled ASS subtitles for video editors
- `src/lib/fonts.ts`: open-licence caption fonts (SIL OFL 1.1, via Fontsource), bundled so captions work offline
- `src/workers/diarize.worker.ts` + `src/lib/diarize.ts`: speaker labels. A segmentation model finds up to 3 voices per 10 s window, a voice-print model describes each, and clustering links them across the file (two voices heard together are never merged). Each word gets the speaker most active while it was spoken; lines are split where the speaker changes
- Translation: Whisper's built-in `translate` task turns any supported language into English (Whisper small is used, since large-v3-turbo can't translate)
- `site/sw.template.js`: the offline service worker, generated per build with the full file list; models are cached by Transformers.js
- `e2e/offline.mjs`: transcribes, then stops the server and the network and transcribes again, asserting every request is served on the device

The page is served cross-origin isolated (COOP/COEP) so multithreaded WASM works. Any third-party asset must send CORS or CORP headers.

## Credits

Models run in your browser and are downloaded from Hugging Face on first use:

- [Whisper](https://github.com/openai/whisper) (MIT), ONNX exports by onnx-community
- [Silero VAD](https://github.com/snakers4/silero-vad) (MIT)
- [pyannote segmentation 3.0](https://huggingface.co/pyannote/segmentation-3.0) (MIT), ONNX export by onnx-community
- [WeSpeaker ResNet34-LM](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); ONNX export by onnx-community
- Caption fonts: Inter, Montserrat, Poppins, Anton, Bebas Neue, Bangers, Lora (SIL OFL 1.1)
