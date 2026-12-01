---
last_mapped_commit: 10ba6218a5373c654a5c3df08cd4262e064821fd
last_mapped_at: 2026-12-01
---
# Testing Patterns

**Analysis Date:** 2026-12-01

## Test Framework

**Runner:**
- Vitest `^5.1.2` (`vitest run`) for unit and module-integration tests.
- No separate `vitest.config.*` exists; Vitest inherits Vite settings from `vite.config.ts` and runs in Node.
- Playwright `^1.65.1` driving installed Google Chrome (`channel: 'chrome'`) against `vite preview` for end-to-end offline/privacy verification (`e2e/offline.mjs`) and accuracy/speed benchmarking (`e2e/bench.mjs`).

**Assertion Library:**
- Vitest built-in `expect` (`import { describe, expect, it } from 'vitest'`) in `src/lib/*.test.ts`.
- Node built-in `node:assert/strict` in `e2e/offline.mjs`.

**Run Commands:**
```bash
npm test                          # Run all Vitest unit tests once (vitest run)
npx vitest                        # Watch mode via Vitest CLI
npx vitest run --coverage         # Coverage (requires installing a coverage provider; none configured)
npm run test:e2e                  # Production build + Playwright offline & privacy check in Chrome
npm run bench -- <folder>         # Production build + WER & speed benchmark against .txt references
npm run lint                      # Static checks via oxlint
npm run build                     # Type-check (tsc -b) + Vite production build
```

## Test File Organization

**Location:**
- Co-locate unit tests directly beside source modules in `src/lib/`.
- Place Playwright scripts, test fixtures, and persistent Chrome cache outside `src/` in `e2e/` (`e2e/offline.mjs`, `e2e/bench.mjs`, `e2e/fixtures/`, `e2e/.profile/`).
- No tests exist in `src/components/`, `src/ui/`, `src/workers/`, or `site/`.

**Naming:**
- Name primary module suites `<module>.test.ts` (`src/lib/edit.test.ts`, `src/lib/vad.test.ts`, `src/lib/diarize.test.ts`).
- Split large domain suites into `<module>.<topic>.test.ts` (`src/lib/captions.test.ts`, `src/lib/captions.layout.test.ts`, `src/lib/captions.speakers.test.ts`, `src/lib/export.test.ts`, `src/lib/export.docs.test.ts`).

**Structure:**
```text
src/lib/
├── <module>.ts
├── <module>.test.ts               # Core unit suite
└── <module>.<topic>.test.ts       # Topic-focused suite
e2e/
├── offline.mjs                    # Online → offline service-worker & zero-leak E2E check
├── bench.mjs                      # Multi-tier WER and RTF benchmark script
├── fixtures/
│   └── offline-check.wav          # E2E speech fixture
└── .profile/                      # Gitignored Chrome profile caching downloaded ONNX models
public/test-media/                 # Sample audio/video + reference .txt / .json files
test-media/                        # Gitignored local test recordings
```

## Test Structure

**Suite Organization (`src/lib/edit.test.ts`):**
```ts
import { describe, expect, it } from 'vitest'
import { History, mergeWithNext, moveBy, remove, setText, setTimes, snapPoints, snapTo, splitAt } from './edit'
import type { Segment, Word } from './types'

const w = (text: string, start: number, end: number): Word => ({ text, start, end })
const withWords: Segment = {
  id: 'a',
  start: 0,
  end: 2,
  text: 'hello big world',
  words: [w(' hello', 0, 0.5), w(' big', 0.6, 1), w(' world', 1.2, 2)],
}
const plain: Segment = { id: 'b', start: 3, end: 5, text: 'second line here' }
const third: Segment = { id: 'c', start: 6, end: 7, text: 'third' }
const segs = [withWords, plain, third]

describe('setText', () => {
  it('updates text and word timings', () => {
    const out = setText(segs, 'a', 'hello small world')
    expect(out[0].text).toBe('hello small world')
    expect(out[0].words!.map((x) => x.text.trim())).toEqual(['hello', 'small', 'world'])
    expect(out[0].words![2].start).toBe(1.2)
    expect(segs[0].text).toBe('hello big world') // immutable
  })
  it('returns the same array when nothing changed', () => {
    expect(setText(segs, 'b', ' second  line here ')).toBe(segs)
  })
})
```

**Patterns:**
- **Setup & Teardown:** Unit tests avoid `beforeEach`, `afterEach`, `beforeAll`, and `afterAll`; each test runs against immutable module constants or fresh per-test objects (`new History()`). In `e2e/offline.mjs` and `e2e/bench.mjs`, clean up `context` and `server` inside `try { ... } finally { ... }` and unregister prior service workers / `hushscribe-shell-*` caches before testing while keeping downloaded models in `e2e/.profile`.
- **Assertions:**
  - Verify reference identity with `.toBe(segs)` when confirming no-op immutability (`src/lib/edit.test.ts`, `src/lib/find.test.ts`, `src/lib/rules.test.ts`).
  - Use `.toBeCloseTo(val, digits)` for floating-point timestamps, sample boundaries, and geometry (`src/lib/vad.test.ts`, `src/lib/frame.test.ts`, `src/lib/diarize.test.ts`, `src/lib/peaks.test.ts`).
  - Use `.toMatchObject(...)` and array `.map(...)` projections for concise assertions on `Segment[]` and `Cue[]` (`src/lib/cues.test.ts`, `src/lib/wer.test.ts`).
  - Verify generated binary containers structurally rather than via snapshots: `src/lib/export.docs.test.ts` parses DOCX output with a test-local `unzip()` helper (`DataView` + `node:zlib`'s `inflateRawSync` + `crc32`).

## Mocking

**Framework:** None (`vi.mock`, `vi.fn`, and `vi.spyOn` are not used; `@testing-library/react` and `jsdom` are not installed).

**Patterns:**
- Keep logic under `src/lib/` pure so 17 of 19 unit test files run without any mocks or browser globals.
- When canvas text metrics are required (`src/lib/captions.layout.test.ts`, `src/lib/captions.speakers.test.ts`), pass a deterministic minimal stub cast as `CanvasRenderingContext2D`:
  ```ts
  // 10 px per character stands in for a real font.
  const ctx = { font: '', measureText: (t: string) => ({ width: t.length * 10 }) } as unknown as CanvasRenderingContext2D
  ```

**What to Mock / Stub:**
- External rendering surfaces (`CanvasRenderingContext2D` with a deterministic `measureText`) when unit-testing layout geometry.

**What NOT to Mock:**
- Pure data pipelines (`words`, `rules`, `edit`, `export`, `diarize`, `vad`, `chunk`, `cues`, `ass`, `zip`, `wer`, `frame`, `peaks`, `find`, `vocabulary`, `segments`).
- Service worker caching and offline network isolation in E2E tests (`e2e/offline.mjs` terminates the preview server, sets `await context.setOffline(true)`, and verifies every request's `response()?.fromServiceWorker()`).

## Fixtures and Factories

**Test Data:**
- Define small inline factory helpers at the top of each `.test.ts` file instead of sharing global fixture modules:
  ```ts
  // src/lib/diarize.test.ts
  const unit = (...v: number[]) => normalize(new Float32Array(v))

  // src/lib/vad.test.ts
  function probsFor(seconds: number, isSpeech: (t: number) => boolean) {
    const n = Math.ceil((seconds * SR) / VAD_WINDOW)
    return Float32Array.from({ length: n }, (_, i) => (isSpeech((i * VAD_WINDOW) / SR) ? 0.9 : 0.05))
  }

  // src/lib/chunk.test.ts
  function tone(seconds: number, amp = 0.5) {
    const a = new Float32Array(seconds * SR)
    for (let i = 0; i < a.length; i++) a[i] = amp * Math.sin(i / 3)
    return a
  }
  ```
- Use scaled sample rates (`const SR = 1000` in `src/lib/chunk.test.ts`) to generate multi-second audio buffers quickly in unit tests.

**Location:**
- Module-local factories and sample arrays: top of each `src/lib/*.test.ts`.
- Offline CI E2E audio clip: `e2e/fixtures/offline-check.wav`.
- Reference clips and `.txt`/`.json` ground truth for accuracy/diarization evaluation: `public/test-media/` (and gitignored `test-media/`).

## Coverage

**Requirements:** None enforced (no coverage thresholds, no `@vitest/coverage-v8` or `@vitest/coverage-istanbul` dependency in `package.json`, no coverage step in `.github/workflows/ci.yml`).

**Current Scope:**
- `npm test` runs `19` test files (`114` passing unit tests) across core modules in `src/lib/` (`ass`, `captions`, `chunk`, `cues`, `diarize`, `edit`, `export`, `find`, `frame`, `peaks`, `rules`, `segments`, `speakers` via `applyDiarization`, `vad`, `vocabulary`, `wer`, `words`, `zip`).
- Untested areas: React components (`src/components/*.tsx`, `src/ui/*.tsx`, `src/App.tsx`), Web Workers (`src/workers/*.ts`), IndexedDB/Web Audio/WebCodecs wrappers (`src/lib/db.ts`, `src/lib/audio.ts`, `src/lib/burn.ts`, `src/lib/transcriber.ts`, `src/lib/diarizer.ts`, `src/lib/fonts.ts`, `src/lib/language.ts`, `src/lib/models.ts`, `src/lib/offline.ts`, `src/lib/theme.ts`), and static site generation (`site/*.ts`).

**View Coverage:**
```bash
npx vitest run --coverage         # Requires installing @vitest/coverage-v8 or @vitest/coverage-istanbul
```

## Test Types

**Unit Tests:**
- Located in `src/lib/*.test.ts`; verify pure formatting, layout, editing, math, DSP, clustering, and readability rules in Node.

**Integration Tests:**
- Co-located in `src/lib/` without mocks when testing multi-module pipelines (`src/lib/captions.speakers.test.ts` combines `buildCues`, `layoutCaption`, and `toAss`; `src/lib/export.docs.test.ts` tests `paragraphs` + `toDocx` + `zip` + `crc32`; `src/lib/diarize.test.ts` tests `applyDiarization` from `src/lib/speakers.ts`).

**E2E Tests:**
- Implemented with Playwright + Chrome in `e2e/offline.mjs` (invoked via `npm run test:e2e` and the CI `test-e2e` job in `.github/workflows/ci.yml`):
  - Serves `dist/` with `vite preview`, registers the Service Worker, transcribes `e2e/fixtures/offline-check.wav` online, shuts down the server, switches Playwright to offline (`context.setOffline(true)`), reloads `/app/`, re-transcribes, asserts transcript regex match (`EXPECT = /network/i`), and asserts `refused` and `network` arrays are empty.
- `e2e/bench.mjs` (`npm run bench -- <folder>`) runs the production build across `--tiers` (`fast,balanced,best`), computes `wordErrorRate` from `src/lib/wer.ts`, and writes `<folder>/bench-results.json`.

## Common Patterns

**Async Testing:**
- Most unit tests are synchronous; dynamic module imports use `async () =>` (`const { applyDiarization } = await import('./speakers')` in `src/lib/diarize.test.ts`).
- E2E tests race status locators (`Promise.race([page.locator('.status.ok').waitFor(...), page.locator('.status.error').waitFor(...)])` in `e2e/offline.mjs`) and inspect Service Worker activation with `page.waitForFunction(...)`.

**Error Testing:**
- Pure unit tests assert defensive return values on invalid/boundary inputs rather than `.toThrow()`:
  ```ts
  // src/lib/edit.test.ts
  expect(splitAt(segs, 'b', 0)).toBeNull()
  expect(splitAt(segs, 'c', 5)).toBeNull()

  // src/lib/export.test.ts
  expect(formatClock(Infinity)).toBe('0:00')
  expect(formatClock(NaN)).toBe('0:00')

  // src/lib/vad.test.ts
  expect(speechRegions(probsFor(30, () => false), 30 * SR, { sampleRate: SR })).toEqual([])
  ```
- `e2e/offline.mjs` explicitly races `.status.error` and throws `new Error(\`Transcription failed: ...\`)` if an error banner renders.

---

*Testing analysis: 2026-12-01*
