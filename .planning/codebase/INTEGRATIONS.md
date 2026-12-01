---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
# External Integrations

**Analysis Date:** 2026-12-01

## APIs & External Services

**ML Model Distribution (Client-Side Downloads Only):**
- **Hugging Face Hub** — Serves quantized ONNX speech, voice-activity, and speaker-diarization models on first use via `@huggingface/transformers` (`env.allowLocalModels = false` in `src/workers/asr.worker.ts` and `src/workers/diarize.worker.ts`). Cross-origin responses satisfy COEP (`Cross-Origin-Embedder-Policy: require-corp`) via CORS/CORP headers as noted in `vercel.json`.
  - SDK/Client: `@huggingface/transformers` `^4.3.2`
  - Auth: None (public `onnx-community/*` repositories)
  - Models downloaded on demand:
    - Whisper ASR (`src/lib/models.ts`, `src/workers/asr.worker.ts`): `onnx-community/whisper-base_timestamped` (~206 MB WebGPU / ~77 MB WASM), `onnx-community/whisper-small_timestamped` (~299 MB WebGPU / ~249 MB WASM), `onnx-community/whisper-large-v3-turbo_timestamped` (~564–759 MB WebGPU / ~1085 MB WASM).
    - Voice Activity Detection (`src/workers/vad.ts`): `onnx-community/silero-vad` (~2 MB WASM).
    - Speaker Diarization (`src/workers/diarize.worker.ts`): `onnx-community/pyannote-segmentation-3.0` (WASM) and `onnx-community/wespeaker-voxceleb-resnet34-LM` (WebGPU with WASM fallback; combined speaker download ~32 MB).

**WASM Runtime Hosting:**
- **Self-Hosted (No External CDN)** — `src/workers/asr.worker.ts` and `src/workers/diarize.worker.ts` explicitly bind `env.backends.onnx.wasm.wasmPaths` to Vite-bundled local `?url` imports of `onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs` and `.wasm` so runtime binaries never load from third-party CDNs.

**Backend / Third-Party APIs:**
- None — All media decoding, transcription, diarization, subtitle editing, document generation (`.docx`, `.srt`, `.vtt`, `.ass`, `.md`, `.txt`, `.json`), and MP4 burn-in run locally in the browser (`src/lib/audio.ts`, `src/lib/export.ts`, `src/lib/burn.ts`, `src/workers/*.ts`). Verified offline execution in `e2e/offline.mjs` fails if any request bypasses the service worker.

## Data Storage

**Databases:**
- **Browser IndexedDB** (`src/lib/db.ts`)
  - Database: `'hushscribe'` (version `1`), object store `'projects'` (`keyPath: 'id'`, index `'updatedAt'`).
  - Client: Native browser `indexedDB` API wrapped in promises (`saveProject`, `getProject`, `deleteProject`, `listProjects`). Calls `navigator.storage?.persist?.()` (`requestPersistence()`) to request persistent storage.
  - Payload: Full `Project` records (`src/lib/types.ts`) including source media `Blob`, `segments`, `words`, `speakers`, waveform `peaks` (`Uint8Array`), `rules`, and `captions` settings.
- **Browser `localStorage`** — Stores UI theme (`hushscribe.theme` in `app/index.html` and `src/lib/theme.ts`), model/language/task/vocabulary defaults (`hushscribe.tier`, `hushscribe.language`, `hushscribe.task`, `hushscribe.vocabulary` in `src/App.tsx`), and user caption presets (`hushscribe.presets` in `src/components/CaptionPanel.tsx`).

**File Storage:**
- Local browser storage and user filesystem only — Input audio/video blobs remain in IndexedDB (`src/lib/db.ts`), and exported transcripts, subtitle files, and captioned MP4s are created in memory (`src/lib/export.ts`, `src/lib/zip.ts`, `src/lib/ass.ts`, `src/lib/burn.ts`) and saved directly via `URL.createObjectURL` + `<a download>`.

**Caching:**
- **PWA App-Shell Service Worker (`site/sw.template.js`, `site/plugin.ts`, `src/lib/offline.ts`):** Precaches `/app/`, `/`, `/site.css`, `/favicon.svg`, `/manifest.webmanifest`, icons, and `/assets/*` (excluding `.woff` and `.map`) under cache key `hushscribe-shell-<sha256-10>`. Serves `/app/` cache-first, static marketing pages network-first with cache fallback, and passes cross-origin requests straight through.
- **Transformers.js Model Cache (`transformers-cache`):** Browser Cache API populated by `@huggingface/transformers` on first model download (`site/sw.template.js`, `site/content.ts`).

## Authentication & Identity

**Auth Provider:**
- None — No user accounts, sign-in, session cookies, or identity tokens exist in the application (`site/content.ts`, `README.md`).

**CI/CD Deployment Credentials:**
- GitHub Actions repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` in `.github/workflows/ci.yml` authorize automated `vercel` CLI deployments (`deploy_vercel` job skips gracefully when unset).

## Monitoring & Observability

**Error Tracking:**
- None — No third-party crash reporting, telemetry, or analytics scripts are included (`site/content.ts`). React UI errors are caught locally by `ErrorBoundary` (`src/components/ErrorBoundary.tsx`), and worker/export failures render in component status UI (`src/components/JobStatus.tsx`, `src/components/SpeakersPanel.tsx`, `src/components/BurnButton.tsx`).

**Logs:**
- Client browser console (`console.info`, `console.warn`, `console.error` across `src/App.tsx`, `src/lib/audio.ts`, `src/lib/offline.ts`, `src/components/BurnButton.tsx`, `src/components/ErrorBoundary.tsx`, `src/workers/*.ts`) and standard static-host HTTP request logs at Vercel (`site/content.ts`).

## CI/CD & Deployment

**Hosting:**
- **Vercel** (`vercel.json`) — Static hosting publishing `dist/` built via `npm run build` on Node `24`. Enforces `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, immutable caching on `/assets/*`, and `no-cache` on `/sw.js` and `/app/*`.

**CI Pipeline:**
- **GitHub Actions** (`.github/workflows/ci.yml`, `.github/workflows/heurix.yml`), generated and drift-checked with **Heurix** (`.heurix.toml`, `Naveen-Boddepalli/heurix`):
  - `test` job: Runs `npm ci`, `npm run lint` (`oxlint`), `npm run build` (`tsc -b && vite build`), and `npm test` (`vitest run`) on `ubuntu-latest` with Node `24.x`.
  - `test-e2e` job: Caches `e2e/.profile` (keyed on `src/lib/models.ts`) via `actions/cache`, ensures Google Chrome is available, and executes `npm run test:e2e` (`e2e/offline.mjs`).
  - `deploy_vercel` job: Uses `npx --yes vercel@68.0.0` (`pull`, `build`, `deploy --prebuilt`) to deploy to production (`main`) or a preview (PRs from this repo) when `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are set.
  - `heurix` workflow (`.github/workflows/heurix.yml`): Runs `hx check --security` on workflow, `.heurix.toml`, `.nvmrc`, `package.json`, or `package-lock.json` changes.
  - **Dependabot** (`.github/dependabot.yml`): Weekly update PRs for `github-actions` and `npm`.
  - All GitHub Actions are pinned to full commit SHAs with `persist-credentials: false` and `contents: read` permissions.

## Environment Configuration

**Required env vars:**
- None required to develop, test, or build (`site/plugin.ts` falls back to `'https://hushscribe.vercel.app'`).

**Optional env vars:**
- `URL` / `SITE_URL` (`site/plugin.ts`) — Overrides canonical origin for static HTML pages, Open Graph metadata, `sitemap.xml`, and `robots.txt`.
- `HEADED` (`e2e/offline.mjs`, `e2e/bench.mjs`, `scripts/readme-media.mjs`) — Runs Playwright Chrome visibly instead of headless.
- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (`.github/workflows/ci.yml`) — Enables CI deployment to Vercel. Optional repository variable `SITE_URL` sets the canonical address for a custom domain.

**Secrets location:**
- GitHub Actions repository secrets (for CI Vercel deployments only). No `.env`, key, or credential files exist in the repository.

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None (internal browser worker `postMessage` channels only: `src/lib/transcriber.ts` ↔ `src/workers/asr.worker.ts`, `src/lib/diarizer.ts` ↔ `src/workers/diarize.worker.ts`, and `src/lib/offline.ts` → `site/sw.template.js` `skip-waiting` message).

---

*Integration audit: 2026-12-01*
