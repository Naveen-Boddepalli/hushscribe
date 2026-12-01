---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Architecture

**Analysis Date:** 2026-12-01

## System Overview

Hushscribe is a purely client-side, offline-capable web application split into two build-time surfaces served from one origin: a static marketing/SEO site at `/` (`site/`) and an interactive React transcription, subtitle editing, speaker diarization, and video caption-burning SPA at `/app/` (`app/index.html` → `src/main.tsx`). All media decoding, ML inference (Whisper ASR, Silero VAD, pyannote segmentation, WeSpeaker embeddings), and H.264 MP4 re-encoding execute locally in the browser across the main thread and dedicated ES module Web Workers.

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         Static Site & PWA Shell                            │
│  `/` `/transcribe/*` `/privacy/`  ──▶  `site/plugin.ts` + `site/render.ts` │
│  Offline Cache (`/sw.js`)         ──▶  `site/sw.template.js`              │
├───────────────────────────────────────────────────────────────────────────┤
│                    Main Thread: React SPA (`/app/`)                        │
│  Orchestrator & State: `src/App.tsx` (`History`, debounced persistence)    │
│  ┌──────────────┬────────────────┬───────────────────┬──────────────────┐  │
│  │ `StartScreen`│ `CaptionStage` │ `TranscriptEditor`│   `Timeline`     │  │
│  │ `Dropzone`   │ `CaptionPanel` │ `FindBar`         │ `SpeakersPanel`  │  │
│  │ `Sidebar`    │ `BurnButton`   │ `useKaraoke`      │ `RulesPanel`     │  │
│  └──────┬───────┴───────┬────────┴─────────┬─────────┴────────┬─────────┘  │
├─────────┼───────────────┼──────────────────┼──────────────────┼────────────┤
│         ▼               ▼                  ▼                  ▼            │
│  Browser Media     Shared Canvas      Pure Domain        Persistence &     │
│  & Export          & Framing          Logic              Preferences       │
│  `src/lib/audio.ts` `src/lib/captions.ts` `src/lib/edit.ts` `src/lib/db.ts`│
│  `src/lib/burn.ts`  `src/lib/frame.ts`   `src/lib/diarize.ts` `localStorage`│
│  (Mediabunny/       `src/lib/cues.ts`    `src/lib/rules.ts`                │
│   WebCodecs)        `src/lib/fonts.ts`   `src/lib/export.ts`               │
├─────────────────────────┬──────────────────────────────────────────────────┤
│   Worker Bridges        │   Dedicated Web Workers (`worker: { format: 'es' }`)│
│  `src/lib/transcriber.ts` ──▶ `src/workers/asr.worker.ts` + `src/workers/vad.ts`│
│  `src/lib/diarizer.ts`    ──▶ `src/workers/diarize.worker.ts`              │
└─────────────────────────┴──────────────────┬───────────────────────────────┘
                                             ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  ML Runtime & Caches (Local Origin WASM + WebGPU + Hugging Face Models)     │
│  `onnxruntime-web` (`?url` assets) · `@huggingface/transformers`           │
│  IndexedDB `hushscribe` (`projects` store) · Cache Storage (`transformers-cache`)│
└────────────────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| App Root & Shell | Initializes theme and service worker; mounts error boundary, update banner, and toaster | `src/main.tsx` |
| Workspace Orchestrator | Owns active `Project`, project list, undo `History`, ASR/diarization job loops, and media playback sync | `src/App.tsx` |
| Worker Bridges | Promise/callback wrappers managing lazy `Worker` instantiation and `jobId` correlation | `src/lib/transcriber.ts`, `src/lib/diarizer.ts` |
| ASR & VAD Worker | Loads Whisper & Silero VAD via Transformers.js, chunks speech, detects language, streams `Segment[]` | `src/workers/asr.worker.ts`, `src/workers/vad.ts`, `src/workers/protocol.ts` |
| Diarization Worker | Runs pyannote segmentation (WASM) + WeSpeaker embeddings (WebGPU/WASM) and agglomerative clustering | `src/workers/diarize.worker.ts`, `src/lib/diarize.ts` |
| Media Decoding & Burning | Streams audio to 16 kHz mono PCM (`Mediabunny` + Web Audio fallback); burns captions to MP4 via WebCodecs | `src/lib/audio.ts`, `src/lib/burn.ts` |
| Shared Caption Renderer | Computes frame crop/pad geometry, groups word cues, and renders captions on 2D/Offscreen canvases | `src/lib/captions.ts`, `src/lib/cues.ts`, `src/lib/frame.ts`, `src/lib/captionStyle.ts` |
| Transcript & Timeline UI | ContentEditable line editing, CSS Custom Highlight karaoke/find, waveform canvas, drag retiming | `src/components/TranscriptEditor.tsx`, `src/components/Timeline.tsx`, `src/components/useKaraoke.ts`, `src/components/FindBar.tsx` |
| Video Preview & Panels | Live `<video>` + `<canvas>` stage with drag positioning, style/speaker/rules inspectors, export menu | `src/components/CaptionStage.tsx`, `src/components/CaptionPanel.tsx`, `src/components/SpeakersPanel.tsx`, `src/components/RulesPanel.tsx`, `src/components/ExportMenu.tsx` |
| Persistence & Exports | IndexedDB `projects` CRUD and export serializers (`TXT`, `SRT`, `VTT`, `MD`, `JSON`, `DOCX`, `ASS`) | `src/lib/db.ts`, `src/lib/export.ts`, `src/lib/ass.ts`, `src/lib/zip.ts` |
| Static Site & SW Builder | Serves/generates static marketing & language pages, `sitemap.xml`, `robots.txt`, and precached `sw.js` | `site/plugin.ts`, `site/content.ts`, `site/render.ts`, `site/sw.template.js` |

## Pattern Overview

**Overall:** Local-First Worker-Offloaded Single-Page Application with a Build-Time Static Site Shell.

**Key Characteristics:**
- **Zero-Backend Privacy Boundary:** No application API server exists. User media and transcripts remain in browser memory and IndexedDB (`hushscribe`); the only runtime network fetches are initial Hugging Face model downloads cached by Transformers.js in `transformers-cache` (bypassed when offline).
- **Single-Renderer Visual Parity:** `drawFrame` (`src/lib/frame.ts`) and `drawCaption` (`src/lib/captions.ts`) operate on the abstract `CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D` interface, guaranteeing the live preview in `src/components/CaptionStage.tsx` matches the burned MP4 exported by `src/lib/burn.ts`.
- **Framework-Agnostic Domain Core:** Pure TypeScript modules in `src/lib/` contain transcript editing (`edit.ts`), subtitle rule validation (`rules.ts`, `wrap.ts`), word grouping (`words.ts`), diarization math (`diarize.ts`), and export formatting (`export.ts`, `ass.ts`, `zip.ts`), keeping UI components thin and enabling fast Node/Vitest testing without DOM mounts.
- **On-Demand Heavy Dependencies:** `mediabunny` is dynamically imported in `src/lib/audio.ts` (`streamDecode`) and via `src/components/BurnButton.tsx` (`import('../lib/burn')`) to keep initial `/app/` bundle load small, while ML runtimes live exclusively inside lazy-created Web Workers.

## Layers

**Static Site & Service Worker Layer:**
- Purpose: Generates SEO landing pages, per-language pages, privacy page, `sitemap.xml`, `robots.txt`, and the versioned offline service worker.
- Location: `site/` (`plugin.ts`, `content.ts`, `render.ts`, `sw.template.js`).
- Contains: Vite plugin hooks (`configureServer`, `transformIndexHtml`, `generateBundle`), HTML templates, and service worker caching rules (`hushscribe-shell-<hash>`).
- Depends on: Node standard library (`node:crypto`, `node:fs`), `vite` plugin API, and built bundle filenames.
- Used by: `vite.config.ts` during `npm run dev`, `npm run build`, and `npm run preview`.

**Presentation & UI Primitives Layer:**
- Purpose: Renders the workspace chrome, start screen, video stage, timeline waveform, inline transcript editor, inspector tabs, and toasts.
- Location: `src/App.tsx`, `src/components/`, `src/ui/`, `src/styles/`.
- Contains: React 19 functional components, `ErrorBoundary` class component (`src/components/ErrorBoundary.tsx`), custom hooks (`src/components/useKaraoke.ts`, `src/lib/theme.ts`), accessible UI primitives (`Menu`, `Range`, `Tabs`, `Toaster`), and CSS token/base/layout sheets.
- Depends on: `react`, `react-dom`, `lucide-react`, and `src/lib/*`.
- Used by: `src/main.tsx` mounts `App`, `ErrorBoundary`, `UpdateBanner`, and `Toaster`.

**Domain & Media Logic Layer:**
- Purpose: Implements pure data transformations, hardware/model selection, browser storage, caption rendering, and file exports.
- Location: `src/lib/` (excluding worker bridge wrappers).
- Contains: Core data model (`src/lib/types.ts`), immutable segment edits + `History` (`src/lib/edit.ts`), VAD/energy chunking (`src/lib/vad.ts`, `src/lib/chunk.ts`), diarization clustering/assignment (`src/lib/diarize.ts`, `src/lib/speakers.ts`), canvas rendering (`src/lib/captions.ts`, `src/lib/frame.ts`, `src/lib/cues.ts`), export serializers (`src/lib/export.ts`, `src/lib/ass.ts`, `src/lib/zip.ts`), IndexedDB wrapper (`src/lib/db.ts`), and Mediabunny decoding/burning (`src/lib/audio.ts`, `src/lib/burn.ts`).
- Depends on: Browser Web APIs (`IndexedDB`, `AudioContext`, `OfflineAudioContext`, `OffscreenCanvas`, `WebCodecs`), `mediabunny`, `@huggingface/transformers` (types and `Tensor` in `src/lib/language.ts`), and Fontsource packages in `src/lib/fonts.ts`.
- Used by: `src/App.tsx`, `src/components/`, and `src/workers/`.

**Web Worker Execution & Protocol Layer:**
- Purpose: Isolates heavy ONNX Runtime Web / WebGPU / WASM ML inference from the UI thread and bundles local `onnxruntime-web` WASM artifacts.
- Location: `src/workers/` (`asr.worker.ts`, `diarize.worker.ts`, `vad.ts`, `protocol.ts`), bridged by `src/lib/transcriber.ts` and `src/lib/diarizer.ts`.
- Contains: Worker message union types, model singleton caches, progress reporters, cancellation sets, and `?url` imports for `onnxruntime-web/ort-wasm-simd-threaded.asyncify.{mjs,wasm}`.
- Depends on: `@huggingface/transformers`, `onnxruntime-web` static assets, and pure math/text helpers from `src/lib/`.
- Used by: `src/App.tsx` via `Transcriber` and `Diarizer` singletons.

## Data Flow

### Primary Request Path (Media Drop → Streaming Transcription)

1. User drops or selects a file in `Dropzone` (`src/components/Dropzone.tsx`), invoking `handleFile` (`src/App.tsx:163`), which creates a `Project` record, saves it to IndexedDB (`src/lib/db.ts:34`), transitions to the workspace view, and invokes `runJob` (`src/App.tsx:98`).
2. On the main thread, `runJob` decodes the `Blob` into 16 kHz mono `Float32Array` PCM via `decodeToMono16k` (`src/lib/audio.ts:16` — streaming `Mediabunny` + `OfflineAudioContext` resampling in 30 s blocks, falling back to `webAudioDecode`) and computes waveform `peaks` (`src/lib/peaks.ts:8`).
3. `transcriber.load(choice, ...)` (`src/lib/transcriber.ts:39`) lazily spawns `src/workers/asr.worker.ts` and loads the `AutomaticSpeechRecognitionPipeline` for the selected `ModelChoice` (`src/lib/models.ts:40`), emitting `download` progress and `ready`.
4. `transcriber.run(...)` (`src/lib/transcriber.ts:51`) clones and transfers the `Float32Array` buffer to `asr.worker.ts:109`. The worker runs Silero VAD (`src/workers/vad.ts:17`) + `chunkBySpeech` (`src/lib/vad.ts:82`)—falling back to `chunkAudio` (`src/lib/chunk.ts:30`) on failure—and trims already-processed chunks if resuming from `fromSeconds`.
5. If `language === 'auto'`, `detectLanguage` (`src/lib/language.ts:8`) runs one decoder pass on the first speech chunk and posts `{ type: 'language' }` back to `App.tsx`.
6. For each speech chunk, `asr.worker.ts:138-155` runs Whisper with `return_timestamps: 'word'` and optional custom vocabulary `decoder_input_ids` (`src/lib/vocabulary.ts:37`), groups word timestamps into subtitle-sized segments (`wordsFromChunks` + `groupWords` in `src/lib/words.ts`), strips cross-chunk hallucinations (`dropRepeats` in `src/lib/segments.ts`), and streams `{ type: 'segments', audioDone }` back to `App.tsx:136`.
7. `App.tsx` appends segments and updates `processedSeconds` in React state; a 400 ms debounced `useEffect` (`src/App.tsx:76`) and a `visibilitychange` flush (`src/App.tsx:87`) persist the updated `Project` to IndexedDB (`saveProject`) so interrupted jobs can resume.

### Speaker Diarization Flow

1. Clicking "Find speakers" in `SpeakersPanel` (`src/components/SpeakersPanel.tsx:74`) triggers `findSpeakers` (`src/App.tsx:438`), which decodes `project.media` to 16 kHz mono PCM via `decodeToMono16k`.
2. `diarizer.run` (`src/lib/diarizer.ts:31`) lazily creates `src/workers/diarize.worker.ts` and posts `{ type: 'diarize', jobId, audio, speakers }`.
3. `diarize.worker.ts:78-122` loads `pyannote-segmentation-3.0` (WASM) and `wespeaker-voxceleb-resnet34-LM` (WebGPU with WASM fallback), batches 10 s windows (5 s stride) through segmentation (`decodeWindow`), extracts single-speaker audio spans (`localSpeakers`, `speakerAudio`), computes normalized voice embeddings (`normalize`), clusters across windows (`cluster`), and aggregates per-frame speaker activity (`aggregate` in `src/lib/diarize.ts`), transferring `activity` `Float32Array` buffers back to the main thread.
4. `App.tsx:457-460` runs `applyDiarization` (`src/lib/speakers.ts:27`) via `assignSpeakers` (`src/lib/diarize.ts:294`), snapping speaker turns to word boundaries and updating `project.segments` (inside undo `History`) and `project.speakers`.

### Video Preview & Burned-In MP4 Export Flow

1. In `CaptionStage` (`src/components/CaptionStage.tsx:80-176`), `buildCues` (`src/lib/cues.ts:48`) transforms `Segment[]` + speaker options into `Cue[]`, `frameGeometry` (`src/lib/frame.ts:33`) computes source crop and output dimensions (capped at 1080p), and `requestVideoFrameCallback` + `requestAnimationFrame` drive `drawFrame` and `drawCaption` (`src/lib/captions.ts:98`) on the stage `<canvas>`.
2. Clicking "MP4 with captions" in `BurnButton` (`src/components/BurnButton.tsx:19`) lazy-loads `src/lib/burn.ts`, checks `canBurn()` (`VideoEncoder` + H.264 support), preloads the active font via `loadFont` (`src/lib/fonts.ts:25`), and runs `mediabunny` `Conversion` with an `OffscreenCanvas` executing the exact same `drawFrame` + `drawCaption` pipeline per video frame, outputting a downloadable `video/mp4` `Blob` without re-encoding compatible audio.

### State Management

- **Workspace & Document State:** Managed via React `useState` and `useRef` in `src/App.tsx`, with `latest` ref bridging async callbacks/keyboard handlers and `History` (`src/lib/edit.ts:138`, capped at 200 immutable `Segment[]` snapshots) powering undo/redo across text edits, splits, merges, retiming, find/replace, rule fixes, and speaker assignment.
- **Persistent Device Storage:** `Project` objects (including `media: Blob`, `peaks: Uint8Array`, `segments`, `rules`, `captions`, `speakers`) live in IndexedDB database `hushscribe`, object store `projects` (`src/lib/db.ts:3-4`).
- **User Preferences:** Stored in `localStorage` under `hushscribe.*` keys (`theme`, `tier`, `language`, `vocabulary`, `task`, `presets`).
- **Imperative Subsystems:** Toast notifications (`src/ui/toast.ts`) and SW update readiness (`src/lib/offline.ts`) use module-level listener `Set`s subscribed by `Toaster` and `UpdateBanner`.

## Key Abstractions

**`Project` & `Segment` Data Model:**
- Purpose: Canonical schema shared across persistence, ASR workers, editor, timeline, caption renderer, and exporters.
- Examples: `src/lib/types.ts`, `src/lib/edit.ts`, `src/lib/db.ts`.
- Pattern: Plain serializable records with immutable `Segment[]` arrays (`start`, `end`, `text`, optional `words?: Word[]`, optional `speaker?: string`) so `History` stores shallow structural snapshots cheaply.

**Worker Job Bridge (`Transcriber` / `Diarizer`):**
- Purpose: Encapsulates lazy ES module `Worker` creation, `jobId` filtering, download/stage progress callbacks, and cooperative cancellation.
- Examples: `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/workers/protocol.ts`.
- Pattern: Singleton class instantiated at module scope in `src/App.tsx:36-37`, dispatching typed discriminated-union messages (`ToWorker`/`FromWorker`, `ToDiarizer`/`FromDiarizer`).

**Shared Canvas Rendering Pipeline (`FrameGeometry` + `Cue` + `drawCaption`):**
- Purpose: Ensures pixel-accurate parity between live video preview and burned MP4 output while sharing cue construction with `.ass` export.
- Examples: `src/lib/frame.ts`, `src/lib/cues.ts`, `src/lib/captions.ts`, `src/lib/ass.ts`.
- Pattern: Pure layout and coordinate-normalized (`0..1` relative `x`, `y`, `maxWidth`, percentage `size`) drawing functions parameterized over `CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D`.

**Dual-Environment Pure Logic (`src/lib/`):**
- Purpose: Enables Node/Vitest unit testing and CLI benchmarking (`e2e/bench.mjs`) without browser DOM or worker shims.
- Examples: `src/lib/wer.ts` (zero imports, loaded directly by `e2e/bench.mjs`), `src/lib/edit.ts`, `src/lib/diarize.ts`, `src/lib/vad.ts`, `src/lib/export.ts`.
- Pattern: Side-effect-free functions accepting typed arrays and plain objects; browser/DOM concerns stay in `src/components/`, `src/lib/db.ts`, `src/lib/audio.ts`, `src/lib/burn.ts`, `src/lib/theme.ts`, and `src/lib/offline.ts`.

## Entry Points

**`/app/` SPA Entry (`app/index.html` → `src/main.tsx`):**
- Location: `app/index.html`, `src/main.tsx`.
- Triggers: Direct browser navigation to `/app/` or CTA links from static pages; configured as Rollup input in `vite.config.ts:20`.
- Responsibilities: Applies pre-paint theme (`app/index.html:9-15`), runs `applyTheme()`, registers `/sw.js` in production (`registerOffline()`), and renders `<ErrorBoundary><App /></ErrorBoundary><UpdateBanner /><Toaster />`.

**Static Site Generator & Dev Middleware (`site/plugin.ts`):**
- Location: `site/plugin.ts` (`sitePages()`), `site/content.ts`, `site/render.ts`.
- Triggers: Loaded as a Vite plugin in `vite.config.ts:13`.
- Responsibilities: Serves `/` and static pages during `vite` dev (`configureServer`), injects canonical `<link>` into `app/index.html` (`transformIndexHtml`), and emits all static HTML pages, `sitemap.xml`, `robots.txt`, and `sw.js` during `vite build` (`generateBundle`).

**Service Worker (`site/sw.template.js` → `dist/sw.js`):**
- Location: `site/sw.template.js`.
- Triggers: Registered on `window.load` in production builds (`src/lib/offline.ts:33`).
- Responsibilities: Precaches `/app/` and hashed `/assets/*` (excluding `.woff` and `.map`) under `hushscribe-shell-<version>`; serves `/app/` cache-first, marketing pages network-first with cache fallback, and passes cross-origin Hugging Face model fetches through to Transformers.js's own cache.

**Web Worker Entries:**
- Location: `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`.
- Triggers: Instantiated lazily via `new Worker(new URL(..., import.meta.url), { type: 'module' })` inside `src/lib/transcriber.ts:28` and `src/lib/diarizer.ts:26`.
- Responsibilities: Run ONNX/Transformers.js pipelines off the main thread.

## Architectural Constraints

- **Cross-Origin Isolation (COOP/COEP):** Multithreaded ONNX WASM (`ort-wasm-simd-threaded.asyncify.wasm`) requires `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, configured in both `vite.config.ts:7-10` and `netlify.toml:10-16`. Every third-party asset fetched by the app (Hugging Face model weights) must support CORS/CORP, and ONNX WASM binaries must be served from local origin (`env.backends.onnx.wasm!.wasmPaths` in `src/workers/asr.worker.ts:19` and `src/workers/diarize.worker.ts:19`), never a CDN.
- **Browser Capability Gates:** WebGPU accelerates Whisper and WeSpeaker embeddings (`src/lib/models.ts:19-30`, `src/workers/diarize.worker.ts:64`) with WASM fallbacks; MP4 caption burning requires WebCodecs `VideoEncoder` with H.264 (`avc`) encoding (`src/lib/burn.ts:30-33`); word-level karaoke/find highlighting depends on the CSS Custom Highlight API (`CSS.highlights`, guarded gracefully in `src/components/useKaraoke.ts:7-8` and `src/components/FindBar.tsx:13-14`).
- **Global / Module-Level Singletons:**
  - `src/App.tsx:36-37`: `transcriber` and `diarizer` worker wrappers.
  - `src/lib/db.ts:6`: cached `dbPromise` for IndexedDB `hushscribe`.
  - `src/lib/offline.ts:2-3`: SW update `pending` callback and `listeners` set.
  - `src/ui/toast.ts:16-18`: global `items` queue and `listeners` set.
  - `src/lib/frame.ts:59-60`: shared scratch `OffscreenCanvas` instances (`small`, `soft`) reused by `drawFrame` blur mode.
  - `src/lib/segments.ts:3`: incrementing `counter` for `newId()`.
  - Worker-scoped singletons in `src/workers/asr.worker.ts:22-24`, `src/workers/vad.ts:9`, and `src/workers/diarize.worker.ts:42-45`.
- **Circular Imports:** None detected across `src/` or `site/`. Type-only imports keep boundaries acyclic (`src/lib/types.ts` → `src/lib/captionStyle.ts`; `src/lib/frame.ts` → `src/lib/captions.ts`; `src/lib/transcriber.ts` → `src/workers/protocol.ts`).
- **Audio Normalization & Memory:** Both Whisper ASR and pyannote/WeSpeaker diarization expect 16 kHz mono `Float32Array` PCM (`SAMPLE_RATE = 16000` in `src/lib/audio.ts:1`, `SR = 16000` in `src/lib/diarize.ts:12`). `streamDecode` resamples in 30 s blocks with 0.25 s overlap padding to avoid holding both full-rate stereo PCM and resampled PCM for long videos.

## Anti-Patterns

### Full-Blob Project Rewrites and Full-Table Reads in IndexedDB

**What happens:** `Project` embeds the full media `Blob` inline (`src/lib/types.ts:57`). `src/App.tsx:76-80` debounces `saveProject(project)` by 400 ms on any `project` state change (every streaming ASR chunk, text edit, rule tweak, or caption drag), rewriting the entire record via `s.put(p)` (`src/lib/db.ts:34`). Additionally, `listProjects()` (`src/lib/db.ts:40-45`) calls `s.getAll()`, loading every project's `media` `Blob` and `peaks` into memory only to map down to `ProjectSummary`.
**Why it's wrong:** On long videos (hundreds of MBs), frequent edits or streaming chunks repeatedly rewrite the large media `Blob` in IndexedDB, and listing sidebar projects reads all stored media blobs.
**Do this instead:** Separate immutable media blobs (`media` store keyed by `projectId`) and lightweight metadata/transcript records (`projects` store) in IndexedDB so metadata listing and transcript/caption auto-saves never touch the media `Blob`.

### Cross-Component DOM Selector Coupling

**What happens:** `src/App.tsx:391-401` (`nextIssue`) queries `.seg.has-issue` and `.editor` with `document.querySelectorAll`; `src/components/FindBar.tsx:39,60` queries `.transcript [data-id="..."] .text`; and `src/components/useKaraoke.ts:43` queries `[data-id="..."] .text` assuming a single `Node.TEXT_NODE` child.
**Why it's wrong:** Renaming CSS classes or changing DOM structure inside `src/components/TranscriptEditor.tsx` silently breaks scroll-to-issue, find highlighting, and karaoke highlighting without TypeScript compile errors.
**Do this instead:** Expose an explicit imperative registry or ref map of row text elements from `TranscriptEditor` (`useImperativeHandle` or callback ref registration) rather than querying internal CSS selectors across components.

### Split Undo Semantics Between Segments and Project Metadata

**What happens:** `History` (`src/lib/edit.ts:138`) versions only `Segment[]`. Actions in `src/App.tsx` that modify both `segments` and `project.speakers` (`onSpeaker` with `'new'` at `src/App.tsx:358-363`, `findSpeakers` at `src/App.tsx:458-459`, and `clearSpeakers` at `src/App.tsx:472-476`) update `project.speakers` outside `History`. Notably, `clearSpeakers` sets `speakers: undefined` immediately, whereas `mergeSpeakers` leaves entries in `project.speakers` so undo still displays names.
**Why it's wrong:** Undoing `clearSpeakers` restores `segment.speaker` IDs (`S1`, `S2`) while `project.speakers` remains `undefined`, stripping speaker names and hiding speaker UI.
**Do this instead:** Include `speakers` (or snapshot `{ segments, speakers }`) in `History` when speaker metadata mutates alongside segment assignments.

### Asymmetric Worker Protocol Organization and Unsynchronized Worker Locks

**What happens:** `asr.worker.ts` isolates message contracts in `src/workers/protocol.ts`, whereas `src/workers/diarize.worker.ts:25-40` defines and exports `ToDiarizer`/`FromDiarizer` inside the worker file itself (`src/lib/diarizer.ts:1` imports from the worker module). Furthermore, `Transcriber` (`src/lib/transcriber.ts:23-24`) and `Diarizer` (`src/lib/diarizer.ts:35-36`) overwrite single-slot `onmessage`/`onerror` handlers without guarding concurrent calls, and `App.tsx:221` checks only `busy` (transcription phase), allowing users to switch projects while diarization is running without cancelling the worker.
**Why it's wrong:** Concurrent invocations on either worker singleton would orphan earlier promises, and project switching during diarization leaves background WebGPU/WASM compute running on the old audio until completion.
**Do this instead:** Extract `diarize.worker.ts` types into `src/workers/` protocol definitions, guard active jobs inside `Transcriber`/`Diarizer` (rejecting or cancelling stale jobs), and cancel active diarization when switching projects or deleting the active project.

## Error Handling

**Strategy:** Catch errors at async job boundaries and UI root, surface clear user-facing messages inline or via toasts, and degrade gracefully across optional browser APIs.

**Patterns:**
- **React Render Boundary:** `src/components/ErrorBoundary.tsx` catches unexpected React render exceptions at the root (`src/main.tsx:19`), offering reload or recovery while reassuring users their IndexedDB data persists.
- **Worker Error Propagation:** Both `src/workers/asr.worker.ts:167-170` and `src/workers/diarize.worker.ts:134-137` wrap `onmessage` handlers in `try/catch` and post `{ type: 'error', message, jobId }`; `Transcriber` and `Diarizer` also attach `worker.onerror` so worker crashes reject the active Promise.
- **Graceful Capability Fallbacks:**
  - `decodeToMono16k` (`src/lib/audio.ts:16-24`): falls back from `Mediabunny` streaming decode to `AudioContext.decodeAudioData`.
  - `planChunks` (`src/workers/asr.worker.ts:62-82`): falls back from Silero VAD (`src/workers/vad.ts`) to RMS energy chunking (`src/lib/chunk.ts`) if Silero fails to load or run.
  - `diarize.worker.ts:65-70`: falls back from WebGPU to WASM if WeSpeaker model initialization fails on WebGPU.
  - `burn.ts` / `BurnButton.tsx`: checks `canBurn()` before encoding, reports missing WebCodecs H.264 support, and maps `AbortSignal` to clean cancellation (`idle` state).
  - `find.ts` / `useKaraoke.ts`: feature-detect `CSS.highlights` and `Highlight` so older browsers still edit and play without crashing.

## Cross-Cutting Concerns

**Logging:**
- Direct `console.info`, `console.warn`, and `console.error` calls for diagnostics, timing metrics (`vadMs`, `DiarizeStats`, burned MP4 dimensions/size/ms), and fallback warnings (`src/App.tsx:120,156,295,454,462`; `src/lib/audio.ts:21`; `src/lib/offline.ts:46`; `src/workers/asr.worker.ts:75`; `src/workers/diarize.worker.ts:68,135`). No external telemetry or analytics SDK is used.

**Validation:**
- Subtitle readability constraints (`maxCharsPerLine`, `maxLines`, `minDuration`, `maxDuration`, `maxCps`) are validated via `checkSegment`/`checkAll` and auto-remediated via `fixSegments` (`src/lib/rules.ts`), with numeric input bounds enforced in `src/components/RulesPanel.tsx:39-42`.
- Timeline edits enforce non-overlapping neighbor bounds and `MIN_SEGMENT = 0.1` s in `setTimes` and `moveBy` (`src/lib/edit.ts:102-135`).
- `localStorage` preset JSON parsing is guarded with `try/catch` and `Array.isArray` in `src/components/CaptionPanel.tsx:27-34`; missing project fields added in newer versions are hydrated via `withDefaults` (`src/lib/captionStyle.ts:152`) and `DEFAULT_RULES` (`src/lib/types.ts:39`).

**Authentication:**
- Not applicable. There are no user accounts, login flows, API tokens, or server sessions; all data is local to the browser origin.

---

*Architecture analysis: 2026-12-01*
