# Contributing to Hushscribe

Thanks for helping. Hushscribe is a static web app: everything (decoding, speech recognition, speaker detection, video export) runs in the browser tab. These notes cover how to run it, how it's tested and what a good pull request looks like.

- [Ways to help](#ways-to-help)
- [The privacy rule](#the-privacy-rule)
- [Set up](#set-up)
- [Project layout](#project-layout)
- [Tests](#tests)
- [Code style](#code-style)
- [What runs on your pull request](#what-runs-on-your-pull-request)
- [Pull requests](#pull-requests)
- [Licence](#licence)

## Ways to help

- **Report a bug** with the [bug form](https://github.com/Naveen-Boddepalli/hushscribe/issues/new?template=bug_report.yml). Say which browser, OS and model you used, and what the status line showed.
- **Share how it runs on your device.** Speed has only been measured on a Mac. After a transcript, the app shows a speed line (for example "11.4× real time"). Numbers from Windows laptops, Linux, Android phones and older GPUs are very useful.
- **Report accuracy problems**: a language, accent or kind of recording that transcribes badly. Don't attach private recordings; describe them, or use a clip you have the rights to share.
- **Fix an issue.** Issues labelled `good first issue` are a good start.
- **Improve the docs**, including the landing pages in `site/`.

For anything bigger than a small fix, please open an issue first so we can agree on the approach before you spend time on it.

## The privacy rule

Hushscribe promises that audio and transcripts never leave the device. Every change has to keep that promise:

- At runtime the app may load **only** its own files and the speech models from Hugging Face. Nothing else.
- No analytics, telemetry, error reporting services, third-party scripts, web fonts or CDNs. Fonts are bundled from Fontsource.
- No accounts, sign-in or server-side storage. Projects live in the browser (IndexedDB).
- After the first visit the app must keep working with no network.

The offline test (`npm run test:e2e`) enforces this: it turns the network off, reloads and transcribes again, and fails if any request tries to leave the device. If your change needs a new network request, open an issue to discuss it first.

## Set up

You need [Node 24](https://nodejs.org/) (see `.nvmrc`) and npm.

```bash
git clone https://github.com/Naveen-Boddepalli/hushscribe.git
cd hushscribe
npm install
npm run dev
```

The landing pages are at <http://localhost:5173/> and the app at <http://localhost:5173/app/>.

Use desktop Chrome or Edge for day-to-day work: they have WebGPU, the fast path. The first transcription downloads a speech model (77 MB to about 1 GB depending on the model and device), which the browser keeps afterwards.

The service worker that makes the app work offline is only registered in production builds. To test offline behaviour or updates, use `npm run build` and `npm run preview` (port 4173). If the preview shows an old version, reload twice or clear the site's data in DevTools.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) and build into `dist/` |
| `npm run preview` | Serve `dist/`, with the service worker |
| `npm run lint` | Lint with [oxlint](https://oxc.rs/docs/guide/usage/linter) |
| `npm test` | Unit tests with Vitest |
| `npm run test:e2e` | Build, then run the offline privacy test in Google Chrome |
| `npm run test:launch` | Build, then check that shared and "Open with" files open as new transcripts (Google Chrome) |
| `npm run test:instant` | Build, then transcribe the fixture clip with Instant (Moonshine) on the GPU and CPU, compare its word times with Whisper's, check the English-only fallback, and transcribe live with it (Google Chrome) |
| `npm run test:confidence` | Build, then transcribe the fixture clip and check every word has a confidence, and that unsure words can be stepped through, marked right and fixed (Google Chrome) |
| `npm run test:live` | Build, then transcribe Chrome's fake microphone and a stand-in tab live, and check the recordings are kept (Google Chrome) |
| `npm run test:cuts` | Build, then cut a line and a word from a synthetic 8-second video and check playback and every export leave them out (Google Chrome) |
| `npm run test:summary` | Build, then summarize a 10-minute, three-topic transcript with keyword titles, a stand-in browser model and the local model (Google Chrome with WebGPU) |
| `npm run test:translate` | Build, then translate a transcript with Opus-MT, a stand-in browser translator and a stalled one (Google Chrome) |
| `npm run test:save` | Build, then check exports through the save dialog and the download fallback, MP4 included (Google Chrome) |
| `npm run bench -- <folder>` | Word error rate and speed for each model, on your own clips |
| `npm run images` | Regenerate the app icons and the social share image |
| `npm run media:readme` | Regenerate the README screenshots and GIF (macOS only) |

## Project layout

```text
app/          HTML entry for the app at /app/
src/
  App.tsx     Workspace state: projects, jobs, undo, playback
  components/ Feature components (start screen, editor, timeline, caption stage, panels)
  ui/         Small shared UI pieces (menu, tabs, range, toasts)
  lib/        Plain TypeScript: editing, exports, captions, audio, storage. Unit tests live here
  workers/    Web Workers for speech recognition, voice activity detection and speakers
  styles/     CSS: design tokens, base styles, layout
site/         Vite plugin that builds the landing, language and privacy pages, sitemap and service worker
public/       Static files copied as-is (icons, manifest, site CSS, share image)
e2e/          Offline privacy test and accuracy benchmark (Playwright)
scripts/      Image and README media generators
docs/         Architecture notes and README images
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces fit together: the transcription pipeline, the workers, the shared caption renderer and where data is stored.

## Tests

**Before every pull request**, run:

```bash
npm run lint && npm run build && npm test
```

**Unit tests** sit next to the code as `src/lib/*.test.ts` and run in Node with no browser. Keep logic in plain modules under `src/lib/` (not in components) so it can be tested this way, and add a test when you fix a bug or add behaviour there.

**The offline test** (`npm run test:e2e`) builds the app and drives a real browser. It needs Google Chrome installed. The first run downloads the ~200 MB Fast model into `e2e/.profile` (ignored by git), so later runs are quicker. Options:

- `HEADED=1 npm run test:e2e` to watch it.
- `BROWSER=firefox` or `BROWSER=webkit` to use Playwright's Firefox or WebKit. Install them first with `npx playwright install firefox webkit`.

**The launch test** (`npm run test:launch`) uses the same browser profile. It posts the clip to the share target the way a phone's share sheet does, then reloads with a stand-in `launchQueue` (Chrome only fills the real one when the operating system launches the installed app). Both files must transcribe. It runs in Chrome only, because Firefox and Safari don't support these manifest features.

**The Instant test** (`npm run test:instant`) transcribes the fixture clip with Whisper base for reference, then with Instant on the graphics card and, with WebGPU hidden, on the CPU. Each time it checks:
- the text;
- that every word has a time and a confidence;
- that the word times are within 0.35 s of Whisper's (median) and 0.9 s (worst).

It also checks the settings: picking Instant sets the language to English, and Hindi or a translation falls back to Fast. Finally it transcribes Chrome's fake microphone live with Instant.

**The confidence test** (`npm run test:confidence`) transcribes the fixture clip with the real model and checks every word comes back with a confidence between 0 and 1, most of them high. So there's always something to step through, it marks the three least sure words unsure if fewer are below the line on their own. It then checks:
- they're underlined and counted;
- F8 selects one and plays just that part;
- "Mark as right" works with undo, redo and a reload;
- typing over a word stops marking it;
- the switch hides and shows the underline.

**The live test** (`npm run test:live`) starts Chrome with a fake microphone that plays the fixture clip on a loop. It checks that lines appear while recording, that stopping keeps every line with a real-length recording that survives a reload, and that a shared tab (a stand-in for the picker, with a picture) becomes a video project. It also checks that a tab shared without sound is refused and that discarding leaves nothing behind.

**The cuts test** (`npm run test:cuts`) records an 8-second video in the page where each second has its own colour and tone, writes a project with one line per second, then cuts a line with its scissors and a word with the shortcut. It checks the strike-through, undo and redo, that playback jumps over the cut, and that SubRip, the edited video, the edited audio and the captioned MP4 all leave out the same 1.5 s. The colour and tone either side of each cut prove picture and sound were cut in the same place. It downloads no models.

**The summary test** (`npm run test:summary`) writes a synthetic transcript (cooking, then football, then space) into the app's database and summarizes it three ways. Every run must put the chapters at the topic changes (3:20 and 6:40). The local-model run downloads Qwen2.5 0.5B (about 790 MB) the first time and needs WebGPU, which headless Chrome on a Mac has.

**The translate test** (`npm run test:translate`) transcribes the fixture clip and translates it into Spanish with the real Opus-MT model (about 115 MB the first time), then into French after a stand-in browser translator stalls. It also checks a language pair nothing can do, and the browser-translator path with a stand-in. The test hides Chrome's own Translator API, because its language packs don't download in automated Chrome.

**The save test** (`npm run test:save`) replaces `showSaveFilePicker` with a fake that records what the app writes, since Playwright can't click through the system's save dialog. It records a short WebM from the fixture clip in the page, transcribes it, and then checks a transcript export, a closed dialog, the MP4 export and the download fallback.

**The benchmark** (`npm run bench -- <folder>`) takes a folder of clips, each with a reference transcript of the same name (`clip.mp3` and `clip.txt`), and prints the word error rate and speed for each model. Keep audio out of the repository; `test-media/` is ignored by git for local clips.

## Code style

There's no formatter config, so match the code around you:

- TypeScript in strict mode, React function components.
- 2-space indent, no semicolons, single quotes, trailing commas in multi-line lists.
- Prefer string unions to `enum`, and discriminated unions (`type`, `kind`, `phase`) for states and worker messages.
- Keep heavy work off the main thread. Speech and speaker models run in `src/workers/`; large libraries such as Mediabunny are imported lazily.
- The caption preview and the MP4 export share one renderer (`src/lib/captions.ts` and `src/lib/frame.ts`). Change caption drawing there, never in a component, so the export keeps matching the preview.
- Colours, spacing and motion come from CSS variables in `src/styles/tokens.css`. Check both the dark and light themes.
- UI text is short and plain. Say what happened and what to do next.
- If you add a dependency, say why in the pull request. It must have a licence compatible with MIT and must not make network requests at runtime.

If what the app does changes, update the README, and the landing pages in `site/content.ts` when they make the same claim. Numbers in either (speeds, sizes, error rates) must be measured, not estimated.

## What runs on your pull request

| Workflow | What it checks | When |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | Lint, build and unit tests; then the offline test in Google Chrome | Every pull request to `main`, except ones that only touch `docs/` or Markdown |
| [Browsers](.github/workflows/browsers.yml) | The offline test in Firefox and WebKit | Pull requests that change the app, and weekly |
| [Heurix](.github/workflows/heurix.yml) | Workflows match the project and follow security rules | Pull requests that change `.github/`, `package.json` or the lockfile |

The offline test runs on CPU in CI, so it can take several minutes. On a first pull request, GitHub may wait for a maintainer to approve the workflows before they run.

If you change a workflow, keep it locked down the way the existing ones are:

- Pin every action to a full commit SHA, with the version in a comment (`uses: actions/checkout@<sha>  # v7`).
- Give the token the least it needs: `permissions: contents: read`.
- Check out with `persist-credentials: false`.
- Never put `${{ github.event.* }}` values straight into a `run:` script; pass them through `env:`.

[Heurix](https://github.com/Naveen-Boddepalli/heurix) checks these. If you have it installed, run `hx check --security` locally. CI also expects `ci.yml` to stay in step with `.heurix.toml`; lines marked `# @heurix:preserve` are hand-tuned and kept as they are.

Dependabot opens weekly pull requests for npm packages and GitHub Actions.

Deploys aren't part of the workflows: Vercel builds `main` and publishes it to [hushscribe.vercel.app](https://hushscribe.vercel.app/). The repository holds no deploy secrets.

## Pull requests

- Branch from `main` and keep each pull request to one change.
- Say what changed and why, and how you tested it (browser, OS, model). Add a screenshot or short clip for anything visible.
- Write commit messages like the existing history: a short summary in the imperative ("Add VTT voice tags for speakers"), then a body if the reason isn't obvious.
- Keep pull requests small enough to review. Several small ones are better than one large one.

## Licence

Hushscribe is [MIT-licensed](LICENSE). By contributing, you agree that your contribution is released under the same licence. Code, models or assets from elsewhere must have a compatible licence and be credited in the README's [Credits](README.md#credits).

---

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem, see [SECURITY.md](SECURITY.md) rather than opening a public issue.
