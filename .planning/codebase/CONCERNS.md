---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
# Codebase Concerns

**Analysis Date:** 2026-12-01

## Tech Debt

**Monolithic Root Component:**
- Issue: `src/App.tsx` (735 lines) concentrates nearly all application state (`device`, `tier`, `language`, `vocabulary`, `task`, `projects`, `project`, `job`, `currentTime`, `follow`, `findOpen`, `spk`, `tab`, `history`, `latest`), IndexedDB persistence effects (`src/App.tsx:76-93`), worker orchestration (`runJob`, `findSpeakers`), global keyboard handlers, undo/redo, editing actions, and workspace layout.
- Files: `src/App.tsx`
- Impact: High coupling prevents isolated testing of state transitions and causes top-level re-renders across workspace children on any project or playback state update.
- Fix approach: Extract dedicated hooks/controllers for project storage (`useProjectStore`), transcription lifecycle (`useTranscription`), diarization (`useDiarization`), and editor/keyboard bindings.

**Untracked Local Test Media Inside `public/` Pollutes Builds:**
- Issue: `public/test-media/` stores ~26 MB of local audio and JSON fixtures (`stereo44.wav`, `interview3.wav`, `interview2.wav`, `gaps.wav`, `stereo48.m4a`, `long.m4a`, `french.wav`, `sample.m4a`, etc.). Vite copies `public/` verbatim into `dist/`, inflating `dist/` from ~34 MB to 60 MB locally, while `.gitignore:25` (`test-media`) ignores any directory named `test-media`—so `public/test-media/` is untracked in git and diverges between local/manual builds and CI builds.
- Files: `public/test-media/`, `.gitignore`
- Impact: Manual `npm run build` / Netlify CLI deploys upload 26 MB of unused test media; root `test-media/` already exists separately.
- Fix approach: Move fixtures out of `public/test-media/` into `test-media/` (or a dev-only Vite middleware) and anchor `.gitignore` to `/test-media`.

**Stale README Media Script & Unchecked Automation Scripts:**
- Issue: `scripts/readme-media.mjs:207,209` still queries pre-redesign DOM structure—setting `.open = true` on `.speakers-panel` and waiting for `.speakers-panel summary`—even though `src/components/SpeakersPanel.tsx:55,84` renders a `<section>` inside `Tabs` (`src/App.tsx:627`) with `<p>` status text. Furthermore, `tsconfig.node.json:22` (`include: ["vite.config.ts", "site"]`) and `tsconfig.app.json:25` (`include: ["src"]`) omit `scripts/` and `e2e/`.
- Files: `scripts/readme-media.mjs`, `scripts/make-images.mjs`, `e2e/offline.mjs`, `e2e/bench.mjs`, `tsconfig.node.json`, `tsconfig.app.json`
- Impact: `npm run media:readme` breaks on the speakers step, and script/E2E regressions go undetected by `tsc -b`.
- Fix approach: Update `scripts/readme-media.mjs` to select the Speakers tab (`role="tab"`) and match `.speakers-panel` status text; include `scripts` and `e2e` in typechecking or a dedicated `tsconfig.scripts.json`.

**Static Site & Manifest Visual Drift:**
- Issue: `public/site.css` (`#fbfaf8`, `#3a5bd9`, `system-ui`), `site/render.ts:5,41` (`#3a5bd9` logo and `theme-color`), `public/manifest.webmanifest:9-10`, and `scripts/make-images.mjs:6` still use the legacy blue/light palette instead of the "Midnight Studio" tokens in `src/styles/tokens.css` (`#09090e`, `#7b82ff`, `Inter Variable`). `ui-plan.md:161-167` also tracks incomplete redesign items (⌘K palette, `?` shortcuts sheet, collapsible sidebar rail, inline rename, undo toast on delete).
- Files: `public/site.css`, `site/render.ts`, `public/manifest.webmanifest`, `scripts/make-images.mjs`, `src/styles/tokens.css`, `ui-plan.md`
- Impact: Marketing pages, PWA splash/theme metadata, and the `/app/` shell present inconsistent branding.
- Fix approach: Align `public/site.css`, `site/render.ts`, `public/manifest.webmanifest`, and `scripts/make-images.mjs` with the Midnight Studio palette and finish or drop deferred `ui-plan.md` items.

**Unchecked Type Escapes on Transformers.js Internals:**
- Issue: `as never` (`src/workers/asr.worker.ts:42,149`, `src/workers/vad.ts:23`, `src/workers/diarize.worker.ts:62`) and `as unknown as` (`src/lib/language.ts:12,20,22`, `src/workers/asr.worker.ts:88`, `src/workers/vad.ts:27`) bypass TypeScript checking to read internal `model.generation_config`, `asr.processor`, `asr.model`, `decoder_input_ids`, `dtype` maps, and custom Silero config.
- Files: `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`, `src/workers/vad.ts`, `src/lib/language.ts`
- Impact: Upstream `@huggingface/transformers` updates can break language detection, vocabulary prompting, or Silero VAD at runtime with no compile-time signal.
- Fix approach: Define explicit structural interfaces with runtime property guards around internal model/tokenizer fields and add worker integration tests.

**Unused CSS Selectors and Legacy Token Aliases:**
- Issue: `src/styles/tokens.css:81-83` keeps legacy `--panel` and `--muted` aliases for canvas code, while `src/styles/app.css:384-388` (`.back-to-playhead`) and `src/styles/app.css:451` (`.burn-note`) have no matching JSX usage.
- Files: `src/styles/tokens.css`, `src/styles/app.css`
- Impact: Dead CSS increases maintenance confusion around active classes.
- Fix approach: Remove unused classes and aliases or wire `.back-to-playhead` into `src/components/TranscriptEditor.tsx`.

## Known Bugs

**`fixSegments` Silently Drops Speaker Labels and Desyncs Word Timings:**
- Issue: When `fixSegments` splits an overlong segment (`src/lib/rules.ts:61-66`), `groupWords(s.words, r)` (`src/lib/words.ts:23-25,32`) and `splitByText(s, maxChars)` (`src/lib/rules.ts:91-102`) construct new `Segment` objects without copying `s.speaker`, and line 63 only restores `id` on `parts[0]`. Additionally, duration extension (`src/lib/rules.ts:82-83`) modifies `start`/`end` without adjusting `s.words` timestamps, and `end = Math.max(end, s.end)` can preserve an existing overlap past `out[i + 1].start` when `start` moves earlier.
- Files: `src/lib/rules.ts`, `src/lib/words.ts`
- Trigger: Run "Find speakers", then click "Fix lines" in the Rules panel on a project containing an overlong speaker-labeled line.
- Workaround: Re-run speaker assignment or reassign speaker labels manually after fixing rules.

**Speaker Metadata Desynchronizes From Undo/Redo History:**
- Issue: `History` (`src/lib/edit.ts:138`) snapshots only `Segment[]`, whereas `project.speakers` is mutated directly via `setProject` (`src/App.tsx:362,459,474`). Calling `clearSpeakers` (`src/App.tsx:472-476`) clears `project.speakers` to `undefined`; pressing Undo (`⌘Z`) restores `speaker` IDs on `segments`, but `activeSpeakers(undefined, ...)` (`src/lib/speakers.ts:14-18`) returns `[]`, hiding all speaker names and pickers in `src/components/TranscriptEditor.tsx:100`. Likewise, `findSpeakers` (`src/App.tsx:459`) overwrites `project.speakers`, losing manual renames on undo.
- Files: `src/App.tsx`, `src/lib/edit.ts`, `src/lib/speakers.ts`, `src/components/TranscriptEditor.tsx`
- Trigger: Label or find speakers, click "Clear" (or re-run "Find speakers"), then press `⌘Z` to undo.
- Workaround: None without re-running diarization or manually re-adding speakers.

**`BurnButton` Leaks Active Export Across Project Switches:**
- Issue: `BurnButton` (`src/components/BurnButton.tsx:15-68`) is not keyed by `project.id`, lacks an unmount `AbortController` cleanup effect, and is only disabled during transcription `busy` (`src/App.tsx:574`), not while burning or diarizing. Switching to another video project, deleting the active project, or returning to StartScreen leaves `burnCaptions()` running in the background, retaining stale progress state across video projects or triggering download with the old `project.name` closure.
- Files: `src/components/BurnButton.tsx`, `src/App.tsx`
- Trigger: Start "MP4 with captions", then open another project or click "New transcript" in the sidebar before export completes.
- Workaround: Wait for the MP4 export to finish or click Cancel on the burn button before switching projects.

**IndexedDB `open()` Permanently Caches Rejection:**
- Issue: `open()` (`src/lib/db.ts:8-19`) caches `dbPromise ??= new Promise(...)` without resetting `dbPromise = null` in `req.onerror` (or handling `onversionchange`/`onclose`).
- Files: `src/lib/db.ts`
- Trigger: Any transient failure on `indexedDB.open('hushscribe', 1)` permanently breaks all subsequent `saveProject`, `getProject`, `listProjects`, and `deleteProject` calls until page reload.
- Workaround: Reload the tab.

**Single-Slot Worker Callbacks in `Transcriber` and `Diarizer` Drop Promises on Restart:**
- Issue: `Transcriber` (`src/lib/transcriber.ts:23-24,41-42,54-55`) stores a single `onMessage`/`onFail` pair, and `Diarizer.run` (`src/lib/diarizer.ts:35-36`) overwrites `w.onmessage` and `w.onerror` directly on the single `Worker`. Calling `cancel()` and starting a new job before the worker finishes its active chunk or embedding (`src/workers/diarize.worker.ts:88,105`) drops the earlier promise without settling it, while the worker still finishes queued work sequentially.
- Files: `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/workers/diarize.worker.ts`, `src/workers/asr.worker.ts`
- Trigger: Cancel diarization during model download/inference and immediately trigger "Find speakers" again, or overlap `Transcriber` calls.
- Workaround: Wait for cancellation to settle before restarting.

**Unclosed Mediabunny `Input` on Error/Abort in `burnCaptions`:**
- Issue: `burnCaptions` (`src/lib/burn.ts:53-90`) creates `new Input(...)` without a `try { ... } finally { input.dispose() }` block (unlike `streamDecode` in `src/lib/audio.ts:180`).
- Files: `src/lib/burn.ts`
- Trigger: Cancel an MP4 burn or hit an error in `getPrimaryVideoTrack()`, `Conversion.init()`, or `Conversion.execute()`.
- Workaround: None; relies on garbage collection.

**`webAudioDecode` Instantiates `AudioContext` Outside `try/finally`:**
- Issue: `src/lib/audio.ts:29` constructs `new AudioContext({ sampleRate: SAMPLE_RATE })` before the `try` block on line 30. Browsers or hardware drivers that reject `{ sampleRate: 16000 }` throw an uncaught platform error instead of closing `ctx` or throwing the friendly message at line 34.
- Files: `src/lib/audio.ts`
- Trigger: Fall back to `webAudioDecode` on a device/browser that rejects 16 kHz `AudioContext` construction.
- Workaround: Use a format/codec handled by `streamDecode`.

**CJK / Non-Space Word Timings and ASS Per-Word Highlights Break:**
- Issue: `retextWords` (`src/lib/words.ts:75`) splits edited text on `/\s+/`, collapsing an edited CJK line into one `Word` token and destroying per-word timings. In `src/lib/ass.ts:31,91`, `cueLines` collapses non-space-delimited words into `[[words.join('')]]`, causing `lines.flat().length === cue.words.length` to fail and silently disabling word highlights in ASS exports for CJK scripts. `cueLines` (`src/lib/ass.ts:37`) also slices by `l.split(' ').length`, which shifts word alignment if any Whisper token contains an internal space.
- Files: `src/lib/words.ts`, `src/lib/ass.ts`
- Trigger: Edit a Chinese/Japanese line, or export ASS with word highlighting enabled on CJK transcripts or multi-word tokens.
- Workaround: Avoid editing CJK lines when preserving word timings, or burn MP4 captions (which use `src/lib/captions.ts` instead of `src/lib/ass.ts`).

**Single-`TextNode` Assumption Breaks Highlights After No-Op Edits:**
- Issue: `FindBar` (`src/components/FindBar.tsx:40-41`) and `useKaraoke` (`src/components/useKaraoke.ts:44-46`) index only `el?.firstChild` and require `Node.TEXT_NODE`. If a browser inserts `<br>` or splits text nodes inside `contentEditable="plaintext-only"` during an edit that normalizes back to the unchanged `segment.text` on blur (`src/lib/edit.ts:21-22`), `key={segment.text}` (`src/components/TranscriptEditor.tsx:140`) does not remount the element, leaving split DOM nodes that break find/karaoke highlights on that line.
- Files: `src/components/FindBar.tsx`, `src/components/useKaraoke.ts`, `src/components/TranscriptEditor.tsx`, `src/lib/edit.ts`
- Trigger: Type and delete trailing whitespace or paste rich/line-broken text that trims back to the original string in a transcript row.
- Workaround: Edit text to a different value and undo, or reload the project.

**Missing `content-visibility` Optimization Claimed by Plan:**
- Issue: `plan.md:242` states long transcripts skip off-screen layout via `content-visibility`, but neither `src/styles/app.css` nor `src/styles/base.css` contains any `content-visibility` rule, so every `<li class="seg">` is laid out eagerly.
- Files: `src/styles/app.css`, `src/styles/base.css`, `plan.md`
- Trigger: Open a multi-hour transcript with thousands of segments.
- Workaround: None.

## Security Considerations

**Unpinned Remote ML Models Without Integrity Verification:**
- Issue: Six model repositories (`onnx-community/whisper-base_timestamped`, `whisper-small_timestamped`, `whisper-large-v3-turbo_timestamped` in `src/lib/models.ts:45-56`; `onnx-community/silero-vad` in `src/workers/vad.ts:6`; `onnx-community/pyannote-segmentation-3.0` and `wespeaker-voxceleb-resnet34-LM` in `src/workers/diarize.worker.ts:22-23`) are downloaded at runtime from Hugging Face without commit `revision` pinning or checksum verification.
- Files: `src/lib/models.ts`, `src/workers/vad.ts`, `src/workers/diarize.worker.ts`
- Current mitigation: `env.allowLocalModels = false` in workers and Transformers.js browser caching (`transformers-cache`); CI E2E (`e2e/offline.mjs`) verifies offline isolation after download.
- Recommendations: Pin immutable Hugging Face commit SHAs on all model loads (or self-host/mirror artifacts with SRI/checksum verification) and validate downloaded tensor shapes.

**Missing Content-Security-Policy (CSP) and Frame Protections:**
- Issue: `netlify.toml:10-16` sets `COOP`, `COEP`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`, but omits `Content-Security-Policy` and `X-Frame-Options` / `frame-ancestors`.
- Files: `netlify.toml`
- Current mitigation: Zero third-party analytics or script tags; static HTML pages contain no user data.
- Recommendations: Add a strict CSP in `netlify.toml` restricting `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:`, `connect-src 'self' https://huggingface.co https://*.hf.co`, and `frame-ancestors 'none'` so browser policy enforces the zero-upload privacy guarantee.

**Global `COEP: require-corp` Fragility:**
- Issue: `netlify.toml:11-16` and `vite.config.ts:7-10` emit `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Opener-Policy: same-origin` on `/*`.
- Files: `netlify.toml`, `vite.config.ts`
- Current mitigation: Hugging Face currently sends compatible CORP/CORS headers for ONNX assets.
- Recommendations: Monitor Hugging Face CDN redirect headers in automated smoke checks and scope COOP/COEP carefully if marketing pages ever embed external assets or if credentialless COEP becomes viable across target browsers.

**Unescaped HTML Interpolation Pattern & Subtitle Export Sanitization:**
- Issue: `site/render.ts:63` injects `p.body` as raw HTML (`site/content.ts:20`), and `site/content.ts:273` interpolates `l.note` unescaped. In `src/lib/export.ts:68-72,104`, `toVtt` escapes `&`/`<`/`>` in speaker names and text, but does not strip newlines or `-->` from speaker names (allowing VTT cue injection if malformed data enters IndexedDB), and `toMarkdown` emits `# ${title}` directly from `project.name`.
- Files: `site/render.ts`, `site/content.ts`, `src/lib/export.ts`, `src/lib/ass.ts`
- Current mitigation: `site/content.ts` strings are static build-time constants, and `SpeakersPanel.tsx:97` caps speaker inputs to single-line `<input maxLength={40}>`.
- Recommendations: Escape or structurally sanitize newlines and `-->` in subtitle exporters (`toSrt`, `toVtt`, `toAss`) and avoid unescaped interpolation helpers in `site/content.ts`.

## Performance Bottlenecks

**IndexedDB Write Amplification & Full `getAll()` Reads on Every Edit:**
- Problem: Every 400 ms debounced change (`src/App.tsx:76-80`)—including typing, caption slider drags, rule edits, and incoming ASR chunks—and every `visibilitychange` (`src/App.tsx:89`) executes `saveProject(project)` (`src/lib/db.ts:34`), rewriting the entire `Project` record including the full `media: Blob` (tens to hundreds of MB) and `peaks: Uint8Array`. Each save then calls `refreshList()` (`src/App.tsx:73`), running `s.getAll()` (`src/lib/db.ts:41`) over every stored `Project` record just to extract `ProjectSummary[]`.
- Files: `src/lib/db.ts`, `src/App.tsx`
- Cause: `media: Blob`, `peaks`, `segments`, and summary metadata share one IndexedDB object store (`projects`).
- Improvement path: Split `media` (and optionally `peaks`) into a separate IndexedDB store written once on import/creation, and iterate an index or lightweight metadata store for `listProjects()`.

**Audio Buffer Cloning and Re-Decoding Across Workers:**
- Problem: `decodeToMono16k` holds the entire 16 kHz `Float32Array` in RAM (~230 MB/hr). `Transcriber.run` (`src/lib/transcriber.ts:65`) clones the full array (`new Float32Array(opts.audio)`) before transferring it to `asr.worker.ts`, temporarily doubling RAM. `findSpeakers` (`src/App.tsx:445`) re-decodes `p.media` from scratch and `Diarizer.run` (`src/lib/diarizer.ts:46`) posts `audio` without a `Transferable[]` list, creating another structured clone.
- Files: `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/App.tsx`, `src/lib/audio.ts`
- Cause: Main thread retains buffers unnecessarily and does not cache or transfer across workers.
- Improvement path: Transfer `audio.buffer` when main thread no longer needs it, or stream/chunk decoded blocks into workers rather than retaining monolithic `Float32Array` buffers on both sides.

**Main-Thread Video Encoding & Heap Buffering in `burnCaptions`:**
- Problem: `burnCaptions` (`src/lib/burn.ts:57-93`) buffers the entire encoded MP4 in memory via `BufferTarget` and `fastStart: 'in-memory'`, and executes frame drawing (`OffscreenCanvas` + WebCodecs `Conversion.execute`) on the main UI thread.
- Files: `src/lib/burn.ts`, `src/components/BurnButton.tsx`
- Cause: In-memory muxing target and main-thread `Conversion` execution.
- Improvement path: Move caption burning into a dedicated Worker (where supported) and stream muxed chunks (e.g., File System Access API / OPFS / chunked stream target) for large videos.

**Redundant 60 fps Caption Redraw & Shared Blur Canvases:**
- Problem: `CaptionStage.tsx:125-134` runs both `requestVideoFrameCallback` and a 60 Hz `requestAnimationFrame` loop during playback, re-measuring word widths (`layoutCaption` / `ctx.measureText`) and re-compositing frames continuously even when `highlight === 'none'` and the video frame hasn't changed. Simultaneously, `src/lib/frame.ts:59-69` shares module-level `small` and `soft` `OffscreenCanvas` singletons between preview and `burnCaptions`, causing dimension reallocations per frame if both run in `'blur'` mode.
- Files: `src/components/CaptionStage.tsx`, `src/lib/frame.ts`, `src/lib/captions.ts`
- Cause: Unconditional dual `rAF` + `rVFC` loop and global mutable scratch canvases.
- Improvement path: Skip `rAF` redraws when `style.highlight === 'none'` (rely on `rVFC`/seek events), memoize word measurements across identical `cue + style + width`, and scope scratch `OffscreenCanvas` instances per renderer/caller.

**Per-Block `OfflineAudioContext` Instantiation in `streamDecode`:**
- Problem: `streamDecode` (`src/lib/audio.ts:134`) calls `resample()` (`src/lib/audio.ts:54-65`) for every 30 s block (~240 `OfflineAudioContext` instances per 2-hour recording).
- Files: `src/lib/audio.ts`
- Cause: Reliance on `OfflineAudioContext` per chunk for resampling.
- Improvement path: Replace or pool resampling with a lightweight synchronous polyphase/linear FIR resampler in JS/WASM for long streams to avoid browser audio-context limits.

**Unvirtualized Transcript DOM & `O(matches)` `querySelector` Loop:**
- Problem: `TranscriptEditor.tsx:62-74` mounts every segment row into the DOM without virtualization or `content-visibility: auto`, and `FindBar.tsx:38-47` calls `document.querySelector(...)` per match on every keystroke or segment edit.
- Files: `src/components/TranscriptEditor.tsx`, `src/components/FindBar.tsx`, `src/styles/app.css`
- Cause: Full list rendering and per-match DOM lookups by `data-id`.
- Improvement path: Restore `content-visibility: auto; contain-intrinsic-size` on `.seg` (or virtualize rows) and index/query visible DOM nodes once per `matches` pass.

**Large Unthrottled Service Worker Precache (~29 MB) & Dual WASM Heaps:**
- Problem: `site/plugin.ts:18-22` + `site/sw.template.js:15-33` precache ~48 files (~29 MB, dominated by 26.8 MB `ort-wasm-simd-threaded.asyncify-*.wasm` and all 7 multi-script font families) via an unthrottled `Promise.all` on first `/app/` visit. Separately, `asr.worker.ts` and `diarize.worker.ts` each instantiate independent ONNX Runtime WASM workers and retain loaded models indefinitely (`asr?.dispose()` runs only on model switch).
- Files: `site/sw.template.js`, `site/plugin.ts`, `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`
- Cause: Monolithic precache list and separate un-evicted worker heaps.
- Improvement path: Throttle precache concurrency, split non-Latin font subsets into runtime cache-on-use, and add explicit worker disposal/idle teardown.

## Fragile Areas

**Non-Cancellable Pre-Transcription Phases & Missing Error Handlers:**
- Files: `src/App.tsx`, `src/components/BurnButton.tsx`, `src/components/CaptionStage.tsx`
- Why fragile: `App.tsx:610` only exposes a Stop button during `job.phase === 'transcribing'`, leaving users unable to cancel a stalled 564 MB–1.08 GB model download (`loading`), decoding (`decoding`), or VAD (`finding`) while sidebar navigation is disabled (`busy`). Additionally, debounced `saveProject` (`App.tsx:78,89`), `copyCredit` (`BurnButton.tsx:73`), and `m.play()` (`App.tsx:334`) drop `.catch()` handlers, and `<audio>`/`<video>` (`App.tsx:604`, `CaptionStage.tsx:234`) have no `onError` handler when Mediabunny decodes audio from a container (e.g., MKV) that HTML5 media elements cannot play.
- Safe modification: Wire `AbortController` through decoding/model loading/VAD, catch and surface IndexedDB `QuotaExceededError` via `toast()`, and add media element `onError` fallbacks.
- Test coverage: Untested (`0` component/UI tests for `App.tsx`, `BurnButton.tsx`, `CaptionStage.tsx`).

**Concurrent Job State Across Transcription, Diarization, and MP4 Burn:**
- Files: `src/App.tsx`, `src/components/SpeakersPanel.tsx`, `src/components/BurnButton.tsx`, `src/components/Sidebar.tsx`
- Why fragile: `busy` (`src/App.tsx:96`) gates UI navigation and action buttons only for ASR transcription, allowing users to start diarization (`findSpeakers`) or MP4 burning (`BurnButton`) and simultaneously switch, re-transcribe, or delete projects.
- Safe modification: Unify active background job tracking per project (`asr`, `diarize`, `burn`) and cancel or block conflicting project switches cleanly.
- Test coverage: Untested.

**Service Worker Offline Fallback & URL Matching:**
- Files: `site/sw.template.js`, `src/lib/offline.ts`
- Why fragile: `page()` (`site/sw.template.js:68`) falls back to `/` if an uncached marketing page fails offline, and asset cache lookup (`line 83`) uses `caches.match(req, { ignoreVary: true })` without `ignoreSearch` (unlike `pageKey` for navigations). Also, `registerOffline()` (`src/lib/offline.ts:44`) schedules an unconditional hourly `reg.update()` without clearing on teardown or checking visibility.
- Safe modification: Keep `e2e/offline.mjs` passing whenever touching `site/sw.template.js`, `site/plugin.ts`, or `src/lib/offline.ts`, and verify update activation paths manually or in Playwright.
- Test coverage: Only `/app/` reload offline path is tested in `e2e/offline.mjs`; update banner flow (`UpdateBanner.tsx` + `skip-waiting`) and non-`/app/` offline routes are untested.

**Heuristic Speaker Diarization Clustering:**
- Files: `src/lib/diarize.ts`, `src/workers/diarize.worker.ts`, `src/lib/speakers.ts`
- Why fragile: Cosine distance threshold `0.4` (`src/lib/diarize.ts:143`) and `minShare = 0.05` (`line 200`) are tuned on synthetic macOS TTS clips (`plan.md:265`), and `assignSpeakers` (`src/lib/diarize.ts:294`) models only one speaker per word (`plan.md:263`). Real-world crosstalk, room noise, or telephone audio can over-merge similar voices or misattribute short interjections.
- Safe modification: Calibrate changes against real multi-speaker recordings using `speakerError()` (`src/lib/diarize.ts:339`) alongside `src/lib/diarize.test.ts`.
- Test coverage: `diarize.ts` math has unit tests on synthetic vectors (`src/lib/diarize.test.ts`), while `diarize.worker.ts` model execution and real-audio accuracy have no automated test coverage.

## Scaling Limits

**Client Memory Ceiling on Long Media & Burn Exports:**
- Current capacity: Verified up to a ~60.5-minute 11 MB AAC file (`plan.md:326-330`).
- Limit: A 2-hour file requires ~460 MB for the 16 kHz `Float32Array`, spiking near ~920 MB during `Transcriber.run` cloning (`src/lib/transcriber.ts:65`). Diarization's `N × N` `Float64Array` distance matrix (`src/lib/diarize.ts:146`, up to `N ≈ 4,320` for 2 hours at 10 s windows / 5 s step) adds up to ~149 MB plus `O(N^2)` clustering and 1-by-1 embedding calls. `burnCaptions` (`src/lib/burn.ts:57`) buffers the full output MP4 in JS heap RAM alongside the input `Blob`, bounding safe exports to relatively short/medium clips before hitting 2–4 GB browser tab limits.
- Scaling path: Stream/slice audio into ASR and diarization workers by window, cap/approximate `N` or use sparse/online clustering for multi-hour diarization, and stream MP4 output chunks instead of `BufferTarget`.

**Browser Storage Quota Pressure Without Eviction Controls:**
- Current capacity: Stores full original `media: Blob` per project in IndexedDB (`src/lib/db.ts`), ~29 MB app precache (`dist/sw.js`), 77 MB–1.085 GB per cached Whisper model (`src/lib/models.ts:45-56`), and ~32 MB speaker models (`src/components/SpeakersPanel.tsx:36`).
- Limit: Exceeding browser origin quota triggers unhandled `QuotaExceededError` in background `saveProject` calls (`src/App.tsx:78,89`), and `navigator.storage.persist()` (`src/lib/db.ts:48-50`) is ignored if denied, leaving models and transcripts subject to silent browser eviction.
- Scaling path: Inspect `navigator.storage.estimate()`, surface quota warnings and model/media cleanup actions, and optionally allow storing transcript-only projects without retaining the full source video `Blob`.

## Dependencies at Risk

**Cutting-Edge Toolchain Versions (`typescript ~7.0.2`, `vite ^8.4.0`, `vitest ^5.1.2`, `oxlint ^1.94.0`):**
- Risk: Uses very early/bleeding-edge major releases (`typescript ~7.0.2`, `vite 8` / Rolldown, `vitest 5`, `react 19.3.1`) where plugin, worker bundling, or TypeScript diagnostics changes can introduce subtle regressions (`package.json:29-42`).
- Impact: Dependency updates via `.github/dependabot.yml` may break worker ES bundling (`vite.config.ts:16`), WASM `?url` asset emission, or type checks.
- Migration plan: Pin exact verified minor versions when stabilizing and keep `npm run lint && npm run build && npm test && npm run test:e2e` gating every Dependabot PR (`.github/workflows/ci.yml`).

**`@huggingface/transformers ^4.3.2` & `onnxruntime-web` 26.8 MB WASM Payload:**
- Risk: Relies on undocumented internal fields of `AutomaticSpeechRecognitionPipeline` (`src/lib/language.ts`, `src/workers/asr.worker.ts`), hardcoded explicit imports of `onnxruntime-web/ort-wasm-simd-threaded.asyncify.{mjs,wasm}?url`, and a 26.8 MB WASM binary (`dist/assets/ort-wasm-simd-threaded.asyncify-*.wasm`).
- Impact: File size exceeds Cloudflare Pages' 25 MiB per-file limit (`plan.md:367`), locking static hosting to providers permitting >25 MB assets (Netlify) and imposing a ~29 MB initial SW precache.
- Migration plan: Keep `netlify.toml` hosting constraints documented, decouple internal pipeline casts behind adapter validation, and evaluate WebGPU-only/split WASM builds if Transformers.js exposes smaller runtime variants.

**`mediabunny ^1.66.5` & Browser WebCodecs Support:**
- Risk: All streaming demuxing and H.264 MP4 muxing depend on `mediabunny` (`src/lib/audio.ts:97`, `src/lib/burn.ts:1-14`) and browser `VideoEncoder` H.264 support (`src/lib/burn.ts:30-33`).
- Impact: Environments without H.264 WebCodecs support cannot burn MP4s, and `mediabunny` API or WebCodecs codec-profile changes can break audio extraction or video export.
- Migration plan: Add automated Playwright E2E coverage for `streamDecode` and `burnCaptions` across containers (MP4, MOV, WebM, MKV).

**Hugging Face Hub Runtime Availability:**
- Risk: First-run ASR, VAD, and diarization model downloads depend entirely on `huggingface.co` / CDN LFS uptime and CORS/CORP headers (`netlify.toml:9`).
- Impact: Any CDN outage or header change blocks new users from initializing models.
- Migration plan: Consider mirroring pinned model revisions on an owned CORS/CORP-enabled bucket or CDN fallback.

## Missing Critical Features

**Storage & Model Cache Management:**
- Problem: No UI exists to inspect storage usage, delete individual cached Whisper/diarization models (~80 MB–1.1 GB), or detach large source video Blobs while keeping transcripts.
- Blocks: Users on storage-constrained devices cannot reclaim disk space without clearing all site data (which wipes IndexedDB transcripts).

**Non-WebCodecs MP4 Export Fallback:**
- Problem: `canBurn()` (`src/lib/burn.ts:30-33`) disables MP4 burning with an error message when H.264 `VideoEncoder` is unavailable (`src/components/BurnButton.tsx:26`), with no fallback encoder (`plan.md:254`).
- Blocks: Users on browsers or Linux setups lacking proprietary H.264 WebCodecs encoding cannot export captioned video files directly.

**Pre-Transcription Cancel & Media Codec Playback Recovery:**
- Problem: No Cancel button exists during `decoding`, `loading`, or `finding` (`src/App.tsx:610`), and no fallback/error feedback exists when HTML `<video>`/`<audio>` cannot play a container that `decodeToMono16k` decoded (`src/App.tsx:604`, `src/components/CaptionStage.tsx:234`).
- Blocks: Aborting stalled large downloads cleanly without reloading, and previewing audio/video files with unsupported HTML5 container codecs (e.g., certain MKV streams).

**Transcript Backup / Project Archive Export-Import:**
- Problem: Projects exist solely inside browser-local IndexedDB (`src/lib/db.ts`); there is no way to export/import a project bundle (transcript, speaker map, caption settings, rules) across browsers or devices.
- Blocks: Moving work between devices or recovering from browser storage eviction.

## Test Coverage Gaps

**Zero React Component, UI Primitive, or State Integration Tests:**
- What's not tested: All 17 files in `src/components/`, all 5 files in `src/ui/`, `src/App.tsx`, and `src/main.tsx` (including `TranscriptEditor.tsx` split/merge/caret restoration, `Timeline.tsx` drag/snap/zoom, `CaptionStage.tsx` drag/preview, `FindBar.tsx`, `BurnButton.tsx`, `SpeakersPanel.tsx`, `RulesPanel.tsx`, `Sidebar.tsx`, `StartScreen.tsx`, `useKaraoke.ts`, `Menu.tsx`, `Tabs.tsx`, `Toaster.tsx`, `ErrorBoundary.tsx`). All 19 existing test files (`1,092` lines, `114` tests) are pure-logic unit tests in `src/lib/*.test.ts` running in Vitest's Node environment.
- Files: `src/App.tsx`, `src/components/*.tsx`, `src/components/useKaraoke.ts`, `src/ui/*.tsx`, `src/ui/toast.ts`
- Risk: Regressions in DOM editing, focus/caret behavior, drag interactions, accessibility, or state synchronization pass CI unnoticed.
- Priority: High

**Zero Worker, ML Pipeline, or Browser-API Module Tests:**
- What's not tested: `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`, `src/workers/vad.ts`, `src/lib/audio.ts`, `src/lib/burn.ts`, `src/lib/db.ts`, `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/lib/language.ts`, `src/lib/models.ts`, `src/lib/offline.ts`, `src/lib/fonts.ts`, `src/lib/theme.ts`, and `src/lib/captionStyle.ts`. In `src/lib/speakers.ts`, only `applyDiarization` is covered indirectly (`src/lib/diarize.test.ts:100`), leaving `mergeSpeaker`, `nextSpeakerId`, `setSpeaker`, `activeSpeakers`, and `speakerColor` without direct tests.
- Files: `src/workers/*.ts`, `src/lib/audio.ts`, `src/lib/burn.ts`, `src/lib/db.ts`, `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/lib/language.ts`, `src/lib/models.ts`, `src/lib/offline.ts`, `src/lib/fonts.ts`, `src/lib/theme.ts`, `src/lib/captionStyle.ts`, `src/lib/speakers.ts`
- Risk: Bugs in IndexedDB persistence, audio resampling seams, WebCodecs MP4 export, custom language detection, or worker cancel/error paths are invisible to `npm test`.
- Priority: High

**Zero Static Site Generator & Service Worker Unit Tests:**
- What's not tested: `site/plugin.ts` (`precacheList`, `sitePages`, `allPages`), `site/render.ts` (`renderPage`, `renderSitemap`), `site/content.ts`, and `site/sw.template.js` routing/cache pruning.
- Files: `site/plugin.ts`, `site/render.ts`, `site/content.ts`, `site/sw.template.js`
- Risk: Broken canonical URLs, invalid XML sitemaps, or missing precache entries can ship undetected.
- Priority: Medium

**Narrow E2E Scope & Unverified Real-World Accuracy/Hardware Matrix:**
- What's not tested: `e2e/offline.mjs` only tests one short English WAV clip on Chrome desktop (`fast` tier) online and offline. Video files, `burnCaptions` MP4 output, subtitle/document downloads, `findSpeakers`, `makeEnglishVersion`, transcript editing/undo, timeline dragging, resume after reload, update banner reload, mobile viewports, and Safari/Firefox have no automated E2E coverage. Per `plan.md:254,263,332-338,357,364`, real-world WER (20-clip benchmark via `e2e/bench.mjs`), real multi-speaker interviews (5 clips), non-English script edge cases (e.g., Hindi on `whisper-base`), Windows/Android performance, and mobile playback of burned MP4s remain unverified.
- Files: `e2e/offline.mjs`, `e2e/bench.mjs`, `plan.md`
- Risk: Core user flows (video caption burning, speaker labeling, cross-browser playback, non-English transcription) lack end-to-end regression protection and real-world accuracy baselines.
- Priority: High

---

*Concerns audit: 2026-12-01*
