---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
# Coding Conventions

**Analysis Date:** 2026-12-01

## Naming Patterns

**Files:**
- Use `PascalCase.tsx` for React components (`src/components/BurnButton.tsx`, `src/components/TranscriptEditor.tsx`, `src/components/ErrorBoundary.tsx`, `src/ui/Menu.tsx`, `src/ui/Range.tsx`, `src/ui/Tabs.tsx`, `src/ui/Toaster.tsx`) and `src/App.tsx`.
- Use `camelCase.ts` prefixed with `use` for standalone React hook files (`src/components/useKaraoke.ts`). Hooks tied to a domain module may live in that `camelCase.ts` file (`useTheme` and `useResolvedTheme` in `src/lib/theme.ts`).
- Use `camelCase.ts` for library modules, TypeScript types, and UI state stores (`src/lib/captionStyle.ts`, `src/lib/types.ts`, `src/lib/diarize.ts`, `src/ui/toast.ts`, `site/content.ts`, `site/plugin.ts`, `site/render.ts`).
- Name Web Worker entrypoints `<domain>.worker.ts` (`src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`) and supporting worker modules `camelCase.ts` (`src/workers/protocol.ts`, `src/workers/vad.ts`).
- Name Node tooling scripts `kebab-case.mjs` in `scripts/` (`scripts/make-images.mjs`, `scripts/readme-media.mjs`) and lowercase `.mjs` in `e2e/` (`e2e/offline.mjs`, `e2e/bench.mjs`).
- Name stylesheets lowercase `.css` in `src/styles/` (`src/styles/tokens.css`, `src/styles/base.css`, `src/styles/app.css`).

**Functions:**
- Use `camelCase` for functions, callbacks, and hooks (`decodeToMono16k`, `applyDiarization`, `buildCues`, `wrapLines`, `useKaraoke`, `useTheme`).
- Use `PascalCase` for React function and class components (`StartScreen`, `CaptionStage`, `ErrorBoundary`, `ExportMenu`).
- Prefix callback props with `on` (`onFile`, `onEdit`, `onSplit`, `onRetime`, `onExport`, `onSegments`, `onProgress`).
- Use `to<Format>` for serializer/formatter functions (`toTxt`, `toSrt`, `toVtt`, `toMarkdown`, `toJson`, `toDocx` in `src/lib/export.ts`; `toAss` in `src/lib/ass.ts`).

**Variables & Constants:**
- Use `camelCase` for local variables, parameters, refs, and React state (`mediaRef`, `pendingFocus`, `speakerCounts`, `activeId`).
- Use `UPPER_SNAKE_CASE` for module-level constants, static lookup tables, and default configs (`SAMPLE_RATE` in `src/lib/audio.ts`, `DEFAULT_RULES` in `src/lib/types.ts`, `DEFAULT_STYLE` and `PRESETS` in `src/lib/captionStyle.ts`, `LANGUAGES` in `src/lib/models.ts`, `SPEAKER_COLORS` in `src/lib/speakers.ts`, `STEPS` in `src/components/JobStatus.tsx`, `MIME` in `src/lib/export.ts`).
- Namespace browser persistence keys with `hushscribe.` (`hushscribe.tier`, `hushscribe.language`, `hushscribe.task`, `hushscribe.vocabulary`, `hushscribe.theme`, `hushscribe.presets`) and Service Worker shell cache keys with `hushscribe-shell-` (`e2e/offline.mjs`).
- Prefix intentionally unused parameters with `_` to satisfy `noUnusedParameters` (`_rules` in `toTxt`, `_speakers` in `speakerColor`, `_options` in `sitePages`).

**Types & Interfaces:**
- Use `PascalCase` for `interface` and `type` declarations (`Segment`, `Word`, `Project`, `CaptionStyle`, `SubtitleRules`, `ToWorker`, `FromWorker`).
- Name component prop interfaces `Props` at file scope (`src/components/StartScreen.tsx`, `src/components/TranscriptEditor.tsx`, `src/components/FindBar.tsx`, `src/components/Timeline.tsx`, `src/components/CaptionPanel.tsx`, `src/components/SpeakersPanel.tsx`, `src/components/RulesPanel.tsx`). Inline the prop type on small 1–4 prop components (`src/components/Dropzone.tsx`, `src/components/BurnButton.tsx`, `src/ui/Menu.tsx`, `src/ui/Range.tsx`, `src/ui/Tabs.tsx`).
- Model finite state machines and worker messages as discriminated unions tagged with `type` (`ToWorker`, `FromWorker`, `ToDiarizer`, `FromDiarizer`), `kind` (`State` in `src/components/BurnButton.tsx`, `ToastInput` in `src/ui/toast.ts`), or `phase` (`Job` in `src/components/JobStatus.tsx`, `SpeakerJob` in `src/components/SpeakersPanel.tsx`).
- Use string literal union types instead of TypeScript `enum` (`export type ModelTier = 'fast' | 'balanced' | 'best'` in `src/lib/types.ts`, `export type ExportFormat = 'txt' | 'srt' | 'vtt' | 'md' | 'json' | 'docx'` in `src/lib/export.ts`).

## Code Style

**Formatting:**
- No Prettier or Biome config exists; follow the codebase's consistent formatting across `.ts`, `.tsx`, `.mjs`, and `.css`:
  - Indent with 2 spaces.
  - Omit trailing semicolons; place a leading `;` before destructuring/array expression statements where Automatic Semicolon Insertion requires it (`;[seg, emb, embProc] = await Promise.all(...)` in `src/workers/diarize.worker.ts`).
  - Use single quotes `'...'` in TypeScript/JavaScript strings and imports; use double quotes `"..."` in JSX attributes and when avoiding apostrophe escapes (`"This browser couldn't decode..."`).
  - Use trailing commas in multiline objects, arrays, parameter lists, and import blocks.
  - Omit braces on single-line `if` statements and early returns (`if (!p) return`, `if (i < 0) return segs`).

**Linting & Type-Checking:**
- Linter: `oxlint` (`npm run lint`) configured in `.oxlintrc.json`:
  ```json
  {
    "$schema": "./node_modules/oxlint/configuration_schema.json",
    "plugins": ["react", "typescript", "oxc"],
    "rules": {
      "react/rules-of-hooks": "error",
      "react/only-export-components": ["warn", { "allowConstantExport": true }]
    }
  }
  ```
- Suppress unavoidable lint rules inline with `// oxlint-disable-next-line <rule>` (`// oxlint-disable-next-line no-control-regex` in `src/lib/export.ts`).
- Type-checker: TypeScript `~7.0.2` via `tsc -b` (`npm run build`) with project references in `tsconfig.json` pointing to `tsconfig.app.json` (`src/`) and `tsconfig.node.json` (`vite.config.ts`, `site/`):
  - `erasableSyntaxOnly: true` forbids `enum`, runtime `namespace`, and constructor parameter properties (declare fields explicitly, as in `History` in `src/lib/edit.ts`).
  - `verbatimModuleSyntax: true` requires explicit `type` markers on type-only imports (`import type { ... }` or `import { withDefaults, type CaptionSettings }`).
  - `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true` are active; `"strict"` is not enabled in `tsconfig.app.json` or `tsconfig.node.json`, and non-null assertions (`!`) are used selectively on DOM/canvas/bounds invariants (`document.getElementById('root')!`, `canvas.getContext('2d')!`).

**CSS & Styling:**
- Define theme variables in `src/styles/tokens.css` (dark default on `:root`, light overrides on `:root[data-theme='light']`), shared element styles in `src/styles/base.css`, and layout/component rules in `src/styles/app.css`.
- Pass dynamic CSS custom properties from React via typed style casts:
  ```tsx
  <span className="ring" style={{ '--p': state.progress } as React.CSSProperties} />
  ```

## Import Organization

**Order:**
1. Side-effect / worker reference directives where needed (`/// <reference lib="webworker" />` in `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`).
2. External packages (`lucide-react`, `react`, `react-dom`, `@huggingface/transformers`, `mediabunny`, or `node:*` built-ins first in `site/plugin.ts`, `e2e/*.mjs`, `scripts/*.mjs`).
3. Stylesheet and font side-effect imports (`import '@fontsource-variable/inter'` and `import './styles/tokens.css'` in `src/main.tsx`, font CSS imports in `src/lib/fonts.ts`).
4. Relative internal imports (`../ui/*`, `./components/*`, `../lib/*`, `./*`).
5. Vite `?url` asset imports at the end of worker import blocks (`import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'` in `src/workers/asr.worker.ts`).

**Path Aliases & Extensions:**
- Do not configure or use path aliases (`@/` or `~/`); use relative paths (`./`, `../`).
- Omit `.ts` / `.tsx` extensions on imports inside `src/` (`import { newId } from './segments'`), except root component mount `import App from './App.tsx'` in `src/main.tsx`.
- Include `.ts` extensions in files covered by `tsconfig.node.json` (`"module": "nodenext"`, `"allowImportingTsExtensions": true`) and Node scripts (`import { sitePages } from './site/plugin.ts'` in `vite.config.ts`, `import { wordErrorRate } from '../src/lib/wer.ts'` in `e2e/bench.mjs`).

**Example (`src/workers/asr.worker.ts`):**
```ts
/// <reference lib="webworker" />
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import { SAMPLE_RATE } from '../lib/audio'
import { detectLanguage } from '../lib/language'
import type { ChunkMethod, FromWorker, ToWorker } from './protocol'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
```

## Error Handling

**Throw & Boundary Pattern:**
- Throw plain `Error` instances with actionable, user-readable messages from library and worker boundaries (`src/lib/audio.ts`, `src/lib/burn.ts`, `src/workers/asr.worker.ts`).
- Convert Web Worker `onerror` events and `{ type: 'error' }` payloads into rejected Promises inside worker wrapper classes (`src/lib/transcriber.ts`, `src/lib/diarizer.ts`).
- Catch async pipeline errors at UI action boundaries (`runJob` and `findSpeakers` in `src/App.tsx`, `run` in `src/components/BurnButton.tsx`), extract the message with `err instanceof Error ? err.message : String(err)`, log with `console.error(err)`, and store the message in UI state / `toast({ kind: 'error', ... })`:
  ```ts
  } catch (err) {
    if (ac.signal.aborted) return setState({ kind: 'idle' })
    console.error(err)
    const message = err instanceof Error ? err.message : String(err)
    setState({ kind: 'error', message })
    toast({ kind: 'error', title: 'MP4 export failed', sub: message })
  }
  ```

**Graceful Fallbacks & Fire-and-Forget Promises:**
- Catch and fall back automatically on hardware/codec/ML runtime capability gaps:
  - `decodeToMono16k` falls back from Mediabunny `streamDecode` to `webAudioDecode` (`src/lib/audio.ts`).
  - `planChunks` falls back from Silero VAD to energy-based `chunkAudio` (`src/workers/asr.worker.ts`).
  - `diarize.worker.ts` falls back from `webgpu` to `wasm` if loading the speaker embedding model on WebGPU rejects (`src/workers/diarize.worker.ts`).
  - `detectDevice` returns `{ webgpu: false, shaderF16: false, memoryGb }` on adapter failure (`src/lib/models.ts`).
- Mark intentionally unawaited promises with `void` and attach `.catch(() => {})` on non-critical operations (`reg.update().catch(() => {})` in `src/lib/offline.ts`, `document.fonts.load(...).catch(() => {})` in `src/lib/fonts.ts`, `canEncodeVideo(...).catch(() => false)` in `src/lib/burn.ts`).
- Wrap the React tree in `ErrorBoundary` (`src/components/ErrorBoundary.tsx`, mounted in `src/main.tsx`) to catch rendering crashes.

## Logging

**Framework:** Native `console` (no logging package).

**Patterns:**
- Use `console.info` for milestone summaries and runtime metrics (`Chunking: ...` and `Speakers` stats in `src/App.tsx`, `Burned captions: ...` in `src/components/BurnButton.tsx`).
- Use `console.warn` for recoverable fallbacks and non-fatal browser capabilities (`src/lib/audio.ts`, `src/lib/offline.ts`, `src/App.tsx`, `src/workers/asr.worker.ts`, `src/workers/diarize.worker.ts`).
- Use `console.error` in catch blocks and `ErrorBoundary.componentDidCatch` (`src/App.tsx`, `src/components/BurnButton.tsx`, `src/components/ErrorBoundary.tsx`, `src/workers/diarize.worker.ts`).
- In Node CLI scripts (`e2e/offline.mjs`, `e2e/bench.mjs`, `scripts/readme-media.mjs`), use `console.log` (often via `const log = (...a) => console.log('·', ...a)`).

## Comments

**When to Comment:**
- Add short inline comments (`// ...`) to explain *why* an invariant, browser quirk, or non-obvious algorithm choice exists rather than restating the line:
  - `// Updaters may run twice in dev; fn is pure and History.push ignores repeats.` (`src/App.tsx`)
  - `// Serve ONNX Runtime from our own origin (bundled by Vite), never a CDN.` (`src/workers/asr.worker.ts`)
  - `// Keep the same object when nothing changed: a new one would rebuild the frame geometry, re-run this effect and call onMeta again, forever.` (`src/components/CaptionStage.tsx`)
- Add a brief header comment at the top of standalone utility modules and scripts summarizing purpose (`src/lib/diarize.ts`, `src/lib/zip.ts`, `src/lib/wer.ts`, `e2e/offline.mjs`, `scripts/make-images.mjs`).

**JSDoc/TSDoc:**
- Use concise `/** ... */` doc comments (often single-line `/** Summary. */`) on exported functions, interfaces, interface fields, and components (`src/lib/types.ts`, `src/lib/edit.ts`, `src/lib/export.ts`, `src/components/JobStatus.tsx`, `src/ui/Tabs.tsx`).
- Omit `@param` and `@returns` JSDoc tags; state units and edge cases directly in prose (`/** Seconds. */`, `/** 0–1. */`, `/** Shortest line the editor will create, in seconds. */`).

## Function Design

**Size & Purity:**
- Keep domain logic in `src/lib/` pure and stateless over immutable data (`Segment[]`, `Word[]`, `Float32Array`, `Uint8Array`).
- Return the exact input array reference unchanged on no-op transformations so React state setters and `History.push` avoid redundant renders/snapshots (`setText`, `mergeWithNext`, `setTimes`, `moveBy` in `src/lib/edit.ts`; `fixSegments` in `src/lib/rules.ts`; `replaceAll` in `src/lib/find.ts`):
  ```ts
  export function setText(segs: Segment[], id: string, text: string): Segment[] {
    const i = indexOf(segs, id)
    if (i < 0) return segs
    const s = segs[i]
    const t = text.replace(/\s+/g, ' ').trim()
    if (t === s.text) return segs
    if (!t) return replaceAt(segs, i, 1)
    const words = s.words?.length ? retextWords(s.words, t, s.start, s.end) : undefined
    return replaceAt(segs, i, 1, { ...s, text: t, words })
  }
  ```
- Use concise arrow expressions for single-line helpers (`export const stripExt = (name: string) => name.replace(/\.[^.]+$/, '')` in `src/lib/export.ts`, `export const newId = () => ...` in `src/lib/segments.ts`).

**Parameters:**
- Accept 1–3 positional arguments for direct transforms (`toSrt(segments, rules, speakers)`), and use an options object for worker/algorithm runners with optional callbacks or tuning knobs (`RunOptions` in `src/lib/transcriber.ts`, `ClusterOptions` in `src/lib/diarize.ts`, `Options` in `src/lib/diarizer.ts`).
- Use ES default parameter values (`duration = Infinity`, `pauseSeconds = 0.8`, `width = 1920`, `height = 1080`) rather than manual fallback chains where positional defaults suffice.

**Return Values:**
- Return `null` when an operation cannot produce a result or is cancelled (`splitAt` in `src/lib/edit.ts`, `cueAt` in `src/lib/cues.ts`, `detectLanguage` in `src/lib/language.ts`, `streamDecode` in `src/lib/audio.ts`, `Diarizer.run` in `src/lib/diarizer.ts`, `History.undo` in `src/lib/edit.ts`).
- Return `[]` or `''` for empty search/match results (`findMatches` in `src/lib/find.ts`, `captionAt` in `src/lib/captions.ts`, `checkSegment` in `src/lib/rules.ts`).

## Module Design

**Exports:**
- Use named exports across all library, UI, component, worker, and site modules (`export function ...`, `export const ...`, `export interface ...`, `export type ...`, `export class ...`).
- `export default function App()` in `src/App.tsx` is the only default export in the codebase.
- Re-export boundary helpers/types explicitly where callers consume a facade (`export { wrapLines } from './wrap'` in `src/lib/rules.ts`, `export type { DiarizeStats }` in `src/lib/diarizer.ts`).

**Barrel Files:**
- Do not create `index.ts` or `index.tsx` barrel files; import directly from the defining module (`./lib/export`, `../ui/Tabs`).

**Module Singletons & Subscriptions:**
- Keep long-lived workers, IndexedDB connections, and UI notification queues as module-scoped singletons with thin subscriber `Set`s (`transcriber` and `diarizer` in `src/App.tsx`, `dbPromise` in `src/lib/db.ts`, `listeners` in `src/ui/toast.ts` and `src/lib/offline.ts`).
- Lazy-load heavy optional dependencies via dynamic `import()` inside async entrypoints (`await import('mediabunny')` in `src/lib/audio.ts`, `await import('../lib/burn')` in `src/components/BurnButton.tsx`).

---

*Convention analysis: 2026-12-01*
