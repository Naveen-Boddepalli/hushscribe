---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
# Codebase Structure

**Analysis Date:** 2026-12-01

## Directory Layout

```text
hushscribe/
├── app/                     # Vite HTML entry for the /app/ React SPA
├── docs/                    # Visual documentation assets (README screenshots and GIF)
├── e2e/                     # Playwright offline/privacy verification & WER/speed benchmark scripts
├── launch/                  # Launch copy and demo video script notes
├── public/                  # Static files copied verbatim to dist/ (icons, manifest, site CSS, test media)
├── scripts/                 # Asset generation scripts (PWA/OG icons and README screenshots/GIF)
├── site/                    # Static marketing/SEO page generator Vite plugin and SW template
├── src/                     # Main TypeScript/React SPA source, domain library, and Web Workers
│   ├── components/          # Feature-level React workspace components & useKaraoke hook
│   ├── lib/                 # Pure domain logic, media decoding/burning, DB, worker bridges, and unit tests
│   ├── styles/              # Design tokens, base element rules, and workspace layout CSS
│   ├── ui/                  # Reusable generic UI primitives (Menu, Range, Tabs, Toaster, toast)
│   └── workers/             # Dedicated ES module Web Workers (ASR, Silero VAD, speaker diarization)
├── test-media/              # Gitignored local audio samples for manual/benchmark runs
├── .github/                 # CI/CD workflows (lint/test/build, Playwright E2E, Netlify deploy, Dependabot)
├── .planning/               # GSD planning and codebase analysis documents
├── netlify.toml             # Hosting headers (COOP/COEP cross-origin isolation, immutable assets, no-cache SW)
├── package.json             # Scripts, React 19 / Transformers.js / Mediabunny / Vite 8 / Vitest 5 deps
├── tsconfig.json            # TypeScript project references (tsconfig.app.json + tsconfig.node.json)
└── vite.config.ts           # Vite bundler config (COOP/COEP dev headers, /app/ rollup entry, sitePages plugin)
```

## Directory Purposes

**`app/`:**
- Purpose: Hosts the HTML shell for the interactive SPA mounted at `/app/`.
- Contains: `app/index.html` with pre-paint theme initialization (`hushscribe.theme`) and `<script type="module" src="/src/main.tsx">`.
- Key files: `app/index.html`.

**`src/`:**
- Purpose: Root of the client-side React transcription, captioning, and diarization application.
- Contains: Bootstrap entry (`src/main.tsx`), main workspace coordinator (`src/App.tsx`), and subdirectories `components/`, `lib/`, `styles/`, `ui/`, `workers/`.
- Key files: `src/main.tsx`, `src/App.tsx`.

**`src/components/`:**
- Purpose: Feature-scoped UI panels, media stage, timeline, and editor wired to `App.tsx` state and callbacks.
- Contains: React `.tsx` components and the `useKaraoke.ts` hook; holds no direct IndexedDB or ONNX/worker setup (except `BurnButton.tsx` lazy-importing `../lib/burn`).
- Key files: `src/components/StartScreen.tsx`, `src/components/Dropzone.tsx`, `src/components/Sidebar.tsx`, `src/components/JobStatus.tsx`, `src/components/CaptionStage.tsx`, `src/components/CaptionPanel.tsx`, `src/components/SpeakersPanel.tsx`, `src/components/RulesPanel.tsx`, `src/components/Timeline.tsx`, `src/components/TranscriptEditor.tsx`, `src/components/FindBar.tsx`, `src/components/ExportMenu.tsx`, `src/components/BurnButton.tsx`, `src/components/UpdateBanner.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/useKaraoke.ts`.

**`src/ui/`:**
- Purpose: Reusable, domain-agnostic UI primitives and notification bus.
- Contains: Accessible dropdown `Menu`, styled `Range` slider, ARIA `Tabs`, `Toaster` view, and imperative `toast.ts` store.
- Key files: `src/ui/Menu.tsx`, `src/ui/Range.tsx`, `src/ui/Tabs.tsx`, `src/ui/Toaster.tsx`, `src/ui/toast.ts`.

**`src/lib/`:**
- Purpose: Domain logic, media pipelines, IndexedDB persistence, worker bridges, shared canvas renderers, exporters, and co-located Vitest unit tests.
- Contains: Pure TypeScript modules (`.ts`) and unit tests (`*.test.ts`):
  - Data & Persistence: `types.ts`, `db.ts`, `theme.ts`, `offline.ts`
  - Audio & Waveform: `audio.ts`, `peaks.ts`
  - Transcription & Chunking: `models.ts`, `transcriber.ts`, `vad.ts`, `chunk.ts`, `language.ts`, `vocabulary.ts`, `words.ts`, `segments.ts`
  - Speaker Diarization: `diarizer.ts`, `diarize.ts`, `speakers.ts`
  - Editing & Rules: `edit.ts`, `find.ts`, `rules.ts`, `wrap.ts`
  - Captions & Video Burn: `captionStyle.ts`, `cues.ts`, `captions.ts`, `frame.ts`, `fonts.ts`, `burn.ts`
  - Exporters & Benchmarks: `export.ts`, `ass.ts`, `zip.ts`, `wer.ts`
- Key files: `src/lib/types.ts`, `src/lib/audio.ts`, `src/lib/burn.ts`, `src/lib/captions.ts`, `src/lib/diarize.ts`, `src/lib/edit.ts`, `src/lib/export.ts`, `src/lib/db.ts`.

**`src/workers/`:**
- Purpose: Off-main-thread Web Worker entry points, ML model execution, and worker message protocol contracts.
- Contains: Whisper ASR worker (`asr.worker.ts`), Silero VAD batched helper (`vad.ts`), speaker diarization worker (`diarize.worker.ts`), and ASR protocol types (`protocol.ts`).
- Key files: `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`, `src/workers/protocol.ts`, `src/workers/vad.ts`.

**`src/styles/`:**
- Purpose: Plain CSS stylesheets using CSS custom properties for dark (`:root`) and light (`[data-theme='light']`) themes.
- Contains: Design tokens, element resets/shared control styles, and feature/workspace layout rules.
- Key files: `src/styles/tokens.css`, `src/styles/base.css`, `src/styles/app.css`.

**`site/`:**
- Purpose: Build-time and dev-server static HTML generator for landing, SEO, language, and privacy pages plus offline service worker generation.
- Contains: Vite plugin (`plugin.ts`), typed page definitions (`content.ts`), HTML/XML/robots renderer (`render.ts`), and SW template (`sw.template.js`).
- Key files: `site/plugin.ts`, `site/content.ts`, `site/render.ts`, `site/sw.template.js`.

**`public/`:**
- Purpose: Static assets copied directly to `dist/` root without Vite bundling.
- Contains: `favicon.svg`, `manifest.webmanifest`, `og.png`, `site.css` (shared by generated static pages), `icons/` (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png`), and `test-media/` sample fixtures.
- Key files: `public/manifest.webmanifest`, `public/site.css`, `public/favicon.svg`.

**`e2e/`:**
- Purpose: End-to-end verification and model accuracy/speed benchmarking against the production `vite preview` server via Playwright Chrome.
- Contains: Offline + zero-network-leakage test (`offline.mjs`), benchmark runner (`bench.mjs`), audio fixture (`fixtures/offline-check.wav`), and gitignored persistent Chrome profile (`.profile/`).
- Key files: `e2e/offline.mjs`, `e2e/bench.mjs`, `e2e/fixtures/offline-check.wav`.

**`scripts/`:**
- Purpose: Developer automation for regenerating static artwork and documentation media via Chrome/Playwright.
- Contains: `make-images.mjs` (renders `public/icons/*` and `public/og.png`) and `readme-media.mjs` (macOS-only script generating `docs/images/*`).
- Key files: `scripts/make-images.mjs`, `scripts/readme-media.mjs`.

## Key File Locations

**Entry Points:**
- `app/index.html`: HTML document root for `/app/` SPA.
- `src/main.tsx`: React root mount, global CSS imports, theme initialization, and service worker registration.
- `src/App.tsx`: Top-level workspace UI and state orchestrator.
- `src/workers/asr.worker.ts`: Whisper ASR + Silero VAD Web Worker entry.
- `src/workers/diarize.worker.ts`: Pyannote + WeSpeaker diarization Web Worker entry.
- `site/plugin.ts`: Dev middleware and production bundle emitter for static site pages and `sw.js`.

**Configuration:**
- `package.json`: Project scripts (`dev`, `build`, `lint`, `preview`, `test`, `images`, `test:e2e`, `bench`, `media:readme`) and dependencies.
- `vite.config.ts`: Build configuration, COOP/COEP headers, ES worker format, and `optimizeDeps.exclude` for `@huggingface/transformers`.
- `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`: TypeScript compiler settings (`src/` vs `vite.config.ts` + `site/`).
- `.oxlintrc.json`: Oxlint rules (`react`, `typescript`, `oxc` plugins, hooks enforcement).
- `netlify.toml`: Production headers (`COOP`, `COEP`, `immutable` `/assets/*`, `no-cache` `/sw.js` and `/app/*`).
- `.heurix.toml` & `.github/workflows/ci.yml`: CI/CD pipeline configuration (`test`, `test-e2e`, `deploy`).
- `.nvmrc`: Pins Node.js major version (`24`).

**Core Logic:**
- `src/lib/types.ts`: `Project`, `Segment`, `Word`, `Speaker`, `SubtitleRules`, `ModelTier`, `Device` types.
- `src/lib/models.ts`: WebGPU/device detection and Whisper tier-to-Hugging Face repo/dtype mapping.
- `src/lib/audio.ts`: Streaming Mediabunny + Web Audio 16 kHz mono PCM decoding.
- `src/lib/transcriber.ts` & `src/lib/diarizer.ts`: Main-thread Promise/event bridges to workers.
- `src/lib/captions.ts`, `src/lib/cues.ts`, `src/lib/frame.ts`, `src/lib/captionStyle.ts`: Shared preview and MP4 burn rendering pipeline.
- `src/lib/burn.ts`: WebCodecs H.264 MP4 re-encoding with burned-in captions.
- `src/lib/export.ts`, `src/lib/ass.ts`, `src/lib/zip.ts`: Subtitle (`srt`, `vtt`, `ass`) and document (`txt`, `md`, `json`, `docx`) generators.
- `src/lib/db.ts`: IndexedDB (`hushscribe` / `projects`) persistence layer.

**Testing:**
- `src/lib/*.test.ts`: 19 co-located Vitest unit test files covering pure domain logic (`ass`, `captions`, `chunk`, `cues`, `diarize`, `edit`, `export`, `find`, `frame`, `peaks`, `rules`, `segments`, `vad`, `vocabulary`, `wer`, `words`).
- `e2e/offline.mjs`: Playwright offline + zero-network verification (`npm run test:e2e`).
- `e2e/bench.mjs`: Playwright WER + speed benchmark (`npm run bench`).

## Naming Conventions

**Files:**
- React components: `PascalCase.tsx` in `src/components/` and `src/ui/` (e.g., `TranscriptEditor.tsx`, `CaptionStage.tsx`, `Toaster.tsx`).
- Hooks & imperative non-component UI helpers: `camelCase.ts` in `src/components/` or `src/ui/` (e.g., `src/components/useKaraoke.ts`, `src/ui/toast.ts`).
- Domain modules: `camelCase.ts` in `src/lib/` (e.g., `captionStyle.ts`, `models.ts`, `edit.ts`).
- Web Workers: `<name>.worker.ts` in `src/workers/` (`asr.worker.ts`, `diarize.worker.ts`); helper modules without `.worker` (`protocol.ts`, `vad.ts`).
- Unit tests: Co-located `<module>.test.ts` or `<module>.<aspect>.test.ts` in `src/lib/` (e.g., `captions.layout.test.ts`, `captions.speakers.test.ts`, `export.docs.test.ts`).
- Scripts & E2E: `kebab-case.mjs` or `lowercase.mjs` ESM scripts (`make-images.mjs`, `readme-media.mjs`, `offline.mjs`, `bench.mjs`).

**Directories:**
- All directories use lowercase or `kebab-case` (`src/components/`, `src/lib/`, `src/workers/`, `test-media/`, `public/test-media/`).

## Where to Add New Code

**New Feature (UI + Domain Logic):**
- Domain calculations & state transforms: Add pure module in `src/lib/<feature>.ts` with types in `src/lib/types.ts` (or feature-local exported interfaces).
- Unit tests: Co-locate as `src/lib/<feature>.test.ts`.
- UI panel / view: Add `src/components/<FeaturePanel>.tsx` and wire props/state into `src/App.tsx` and styles into `src/styles/app.css`.

**New Reusable UI Primitive:**
- Implementation: Add `src/ui/<Primitive>.tsx` (and shared control styles in `src/styles/base.css`), keeping it free of `src/lib/` domain imports.

**New Background ML Pipeline / Worker:**
- Worker entry: Add `src/workers/<name>.worker.ts`; copy the local `ortMjsUrl` / `ortWasmUrl` `wasmPaths` setup from `src/workers/asr.worker.ts`.
- Protocol & Bridge: Define typed messages in `src/workers/<name>Protocol.ts` (following `src/workers/protocol.ts`) and wrap worker lifecycle in `src/lib/<name>Runner.ts`.

**New Export Format:**
- Subtitle or document formats: Add serializer to `src/lib/export.ts`, register its extension in `ExportFormat` and `MIME`, and add the menu entry in `src/components/ExportMenu.tsx`. If the format depends on frame/caption styling (like `src/lib/ass.ts`), keep it in a dedicated `src/lib/<format>.ts` module and branch in `exportAs` (`src/App.tsx:494`) plus `ExportKind` (`src/components/ExportMenu.tsx:5`).

**New Caption Preset or Bundled Font:**
- Presets: Append to `PRESETS` in `src/lib/captionStyle.ts`.
- Fonts: Install `@fontsource/*`, import CSS weights in `src/lib/fonts.ts`, and register metadata in `FONTS` in `src/lib/captionStyle.ts`.

**New Static Marketing / Language Page:**
- Content & Routes: Add page objects to `SEO_PAGES` or `LANGS` in `site/content.ts` and register in `allPages()` in `site/plugin.ts`. Update `public/site.css` if new static markup styles are required.

**Utilities:**
- Shared helpers: Place pure helpers in `src/lib/` (zero browser/DOM imports when usable by workers or `e2e/` Node scripts).

## Special Directories

**`dist/`:**
- Purpose: Production build output containing static pages, `/app/index.html`, hashed `/assets/*`, `sw.js`, `sitemap.xml`, `robots.txt`, and copied `public/` assets.
- Generated: Yes (`npm run build` via `tsc -b && vite build`).
- Committed: No (`.gitignore`).

**`e2e/.profile/`:**
- Purpose: Persistent Google Chrome user profile holding downloaded Hugging Face models (`transformers-cache`) across `npm run test:e2e`, `npm run bench`, and `npm run media:readme` runs; cached in GitHub Actions (`.github/workflows/ci.yml:67-71`).
- Generated: Yes (by Playwright Chrome launch).
- Committed: No (`.gitignore`).

**`test-media/`:**
- Purpose: Local audio/reference media fixtures for manual testing and `npm run bench`.
- Generated: No (manual/local fixtures).
- Committed: No (`.gitignore`).

**`public/test-media/`:**
- Purpose: Tracked sample audio clips and reference transcripts/JSON served under `/test-media/`.
- Generated: No.
- Committed: Yes.

**`docs/` and `launch/`:**
- Purpose: README screenshots/GIF (`docs/images/`) and launch announcement/video copy (`launch/`). CI skips runs when only these directories or `*.md` files change (`.github/workflows/ci.yml:14-17`).
- Generated: `docs/images/` generated via `npm run media:readme`.
- Committed: Yes.

**`.planning/`:**
- Purpose: GSD project planning and codebase map artifacts (`ARCHITECTURE.md`, `STRUCTURE.md`).
- Generated: Yes (by GSD workflows).
- Committed: Yes (orchestrator-managed).

---

*Structure analysis: 2026-12-01*
