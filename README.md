<div align="center">

<img src="public/icons/icon-192.png" width="88" height="88" alt="Hushscribe logo" />

# Hushscribe

**Transcripts, subtitles and captioned videos that never leave your device.**

Drop in audio or video and get an editable transcript, subtitle files, or an MP4 with styled captions burned in.<br />
The speech model runs on your own GPU, inside the browser tab. Nothing is uploaded.

![No upload](https://img.shields.io/badge/uploads-none-2e9e6a?style=flat-square)
![No account](https://img.shields.io/badge/account-not%20needed-2e9e6a?style=flat-square)
![Works offline](https://img.shields.io/badge/offline-after%20first%20visit-3a5bd9?style=flat-square)
![No watermark](https://img.shields.io/badge/watermark-never-3a5bd9?style=flat-square)
![MIT License](https://img.shields.io/badge/license-MIT-3a5bd9?style=flat-square)
![Whisper](https://img.shields.io/badge/speech-Whisper%20%C2%B7%20WebGPU-555?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-555?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-7-555?style=flat-square&logo=typescript)

[Features](#features) · [Demo](#demo) · [How it works](#how-it-works) · [Performance](#performance) · [Privacy](#privacy-verified) · [Run it](#getting-started) · [Roadmap](#roadmap)

</div>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png" />
  <img src="docs/images/app-light.png" alt="The Hushscribe editor: a vertical video with speaker-coloured captions, the transcript with two named speakers, the caption style panel and the waveform timeline" />
</picture>

<p align="center"><sub>A 30-second podcast clip transcribed, split into two named speakers and styled for Reels, without leaving the browser. The audio is synthetic (macOS voices).</sub></p>

---

## Why Hushscribe

Transcription used to mean uploading your recording to someone else's server and paying by the minute. Whisper-class models are now small and fast enough to run in a web page, so Hushscribe does all the work on your machine:

|  | Typical cloud service | Hushscribe |
| --- | --- | --- |
| Your audio | Uploaded to their servers | Stays on your device |
| Account | Required | None |
| Limits | Minutes per month, or per file | None |
| Price | Monthly subscription | Free |
| Captioned video | Often watermarked on free plans | No watermark |
| Offline | No | Yes, after the first visit |

It's built for recordings you can't or don't want to share: interviews with sources, lectures, research participants, client calls, medical or legal conversations. It's also built for creators who need subtitles and captioned Reels without another subscription.

## Features

<table>
<tr>
<td width="50%" valign="top">

### 🎙️ Transcribe
- **OpenAI Whisper** in three sizes (Fast, Balanced, Best). The app picks one for your device and shows the download size first.
- **About 100 languages**, detected automatically, with **word-level timings**.
- **Custom words**: list names and jargon, and Whisper is prompted to spell them your way.
- **Translate** any supported language into English.
- Silence is skipped with **Silero VAD**, and partial results are **saved as they stream in**, so a long file can stop and resume.

</td>
<td width="50%" valign="top">

### ✍️ Edit
- Fix text inline. **Split** with Enter, **join** with Backspace, and **undo or redo** anything.
- **Waveform timeline**: drag a line's edges to retime it (they snap to words) or drag the line to move it. Keyboard nudging works too.
- **Find and replace**, and a **karaoke highlight** of the word being spoken.
- **Subtitle rules**: line length, lines per subtitle, reading speed and time on screen are checked, and **fixed in one click**.

</td>
</tr>
<tr>
<td valign="top">

### 🗣️ Speakers
- **Find speakers** automatically, or tell it how many.
- **Rename**, **merge** and reassign single lines. Each speaker gets a colour in the transcript and the timeline.
- Exports name the speaker at every turn: paragraphs in TXT, Word and Markdown, prefixes in SRT, voice tags in VTT.

<img src="docs/images/speakers-panel.png" alt="Speakers panel with two named speakers" width="100%" />

</td>
<td valign="top">

### 🎬 Captions for Reels, Shorts and TikTok
- **Live preview** drawn by the same renderer as the export, so what you see is what you get.
- **8 presets** (Bold creator, Karaoke, Boxed, Comic…), plus your own.
- **Animated word highlight**: colour, pop or box. 7 bundled open-licence fonts.
- **Speaker colours and names**, **1–5 words per caption**, drag to position.
- **9:16, 1:1, 4:5 or 16:9** by cropping or a blurred fill. **MP4 export with no watermark.**

</td>
</tr>
</table>

### 📦 Export

| Format | For |
| --- | --- |
| **SRT**, **VTT** | Video players, YouTube, the web. VTT keeps speakers as voice tags |
| **ASS** | Styled subtitles for Premiere, DaVinci Resolve, Aegisub and VLC, with the word highlight and speaker colours |
| **MP4** | Captions burned into the picture, re-encoded with your device's hardware encoder (WebCodecs) |
| **Word (DOCX)**, **Markdown**, **TXT** | Readable transcripts: one paragraph per speaker turn, with timestamps |
| **JSON** | Everything, including word timings, for your own scripts |

## Demo

<table>
<tr>
<td width="36%" align="center" valign="top">
<img src="docs/images/captions.gif" alt="Animated captions with a word-by-word highlight, switching colour and name when the speaker changes" width="100%" />
<br /><sub>Rendered frame by frame by the app's own caption renderer: Bold creator preset, word pop, speaker colours and names.</sub>
</td>
<td width="64%" valign="top">
<img src="docs/images/captions-panel.png" alt="Caption style panel: presets, font, size, colours, outline, highlight, speaker options and video shape" width="100%" />
</td>
</tr>
</table>

<details>
<summary><b>More screenshots</b></summary>
<br />

**Start screen.** Choose a model and language, add custom words, then drop in a file.

<img src="docs/images/start.png" alt="Start screen with the model picker, language, output and custom words" />

**Landing page.** Static HTML, generated at build time, with no scripts.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/landing-dark.png" />
  <img src="docs/images/landing-light.png" alt="The Hushscribe landing page" />
</picture>

</details>

## How it works

```mermaid
flowchart LR
  F([Audio or video file]) --> D[Decode<br/>Mediabunny + WebCodecs<br/>16 kHz mono, streamed]
  D --> V[Silero VAD<br/>speech chunks ≤ 28 s]
  V --> W[Whisper<br/>Transformers.js · ONNX Runtime<br/>WebGPU or WASM]
  W --> E[Editor<br/>words, lines, rules, undo]
  D --> S[Speakers<br/>pyannote segmentation<br/>+ WeSpeaker voice prints]
  S --> E
  E --> X[Exports<br/>SRT · VTT · ASS · DOCX · MD · JSON]
  E --> C[Caption renderer<br/>one canvas for preview + export]
  C --> M[MP4<br/>WebCodecs H.264, audio copied]
  E <--> DB[(IndexedDB<br/>projects)]
```

- **Everything heavy runs in Web Workers**, so the page never freezes. ASR and speakers each get their own worker.
- **Models come from Hugging Face on first use** and are cached by the browser. A service worker stores the app itself, about 29 MB (mostly the ONNX Runtime WASM), so it opens and works with no network.
- **Cross-origin isolated** (COOP/COEP headers) so ONNX Runtime can use multithreaded WASM.
- **One caption renderer** draws both the live preview and every frame of the MP4, so the export matches the preview exactly.

## Performance

Measured on a Mac with WebGPU in Chrome. Clean synthetic speech makes every model look good; real recordings with noise, accents and crosstalk are still to be measured.

| Model | Download | Speed (4:39 clip) | Word error rate |
| --- | --- | --- | --- |
| **Fast**: Whisper base | ~206 MB | **11.4×** real time (24 s) | 1.4% |
| **Balanced**: Whisper small | ~299 MB | **5.6×** (50 s) | 0.3% |
| **Best**: Whisper large-v3 turbo | ~564 MB | **4.8×** (58 s) | 0.1% |

| Other steps | Time |
| --- | --- |
| Finding speakers, 1:46 interview | ~4 s (voice prints on WebGPU) |
| MP4 export, 60 s of 1080×1920 video, Bold creator preset | ~12 s |
| Voice activity detection | ~15 s per hour of audio |

The word error rates come from `npm run bench`. Speeds were measured in a focused tab; the benchmark's headless runs are slower. Without WebGPU, Hushscribe falls back to WASM on the CPU with smaller model files (Fast is ~77 MB there).

## Privacy, verified

"Nothing leaves your device" is checked by an automated test, not just promised. `npm run test:e2e` builds the app, serves it and drives Google Chrome:

1. **Online:** open the app, let the service worker store it, and transcribe a clip, which downloads and caches the model.
2. **Offline:** **stop the web server, turn the network off**, reload, and transcribe again.
3. **Check:** the transcript must come back, and every request must be answered by the service worker. No request may fail, and none may reach the network.

A deliberate leak (a request to Hugging Face from the page and from a worker) makes the test fail, so the check has teeth. There are no analytics, no cookies and no accounts. The privacy page (its text is in `site/content.ts`) says what the host can see: ordinary server logs of page loads.

## Browser support

| Browser | Status |
| --- | --- |
| **Chrome, Edge** (desktop) | ✅ Tested. WebGPU, the fastest path |
| **Safari, Firefox** | Expected to work, on WebGPU where the browser has it and WASM otherwise. Not yet tested |
| **Phones** | Should run on WASM with the Fast model. Not yet tested |

The MP4 export needs WebCodecs H.264 encoding. The app checks for it and offers the ASS export when it's missing.

## Getting started

Requires **Node 24** and npm.

```bash
git clone https://github.com/Naveen-Boddepalli/hushscribe.git
cd hushscribe
npm install
npm run dev
```

Open <http://localhost:5173> for the site and <http://localhost:5173/app/> for the app.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server (site at `/`, app at `/app/`) |
| `npm run build` | Type-check and build to `dist/`: app, static pages, sitemap and service worker |
| `npx vite preview` | Serve the build with the offline service worker |
| `npm test` | Unit tests (Vitest): exports, captions, speakers, edits, rules, VAD, WER and more |
| `npm run lint` | oxlint |
| `npm run test:e2e` | The offline and privacy test in Google Chrome (downloads a ~200 MB model once) |
| `npm run bench -- <folder>` | Word error rate and speed per model, for clips with a `.txt` reference |
| `npm run images` | Re-render the PNG icons and share image from the logo |
| `npm run media:readme` | Regenerate the screenshots and GIF in this README (macOS) |

### Project structure

```
app/index.html            the app's entry page (/app/)
src/
  App.tsx                 screens, jobs, project state
  components/             editor, timeline, caption stage and panel, speakers, find, exports
  workers/                ASR (Whisper + VAD) and speaker workers
  lib/                    pure logic, mostly unit tested:
    audio.ts                streaming decode and resampling
    words.ts, edit.ts       word timings, split/join/retime, undo history
    rules.ts, wrap.ts       subtitle rules and fixes
    captions.ts, cues.ts    the caption renderer and caption timing
    burn.ts, frame.ts       MP4 export, cropping and blurred fill
    diarize.ts, speakers.ts speaker clustering and editing
    export.ts, ass.ts       SRT, VTT, TXT, DOCX, Markdown, JSON, ASS
site/                     landing, SEO and language pages, built by a Vite plugin; service worker template
e2e/                      offline/privacy test and the benchmark
launch/                   launch posts and checklist
plan.md                   product plan, milestones and measurements
```

## Deployment

Hushscribe is a static site. `netlify.toml` holds the build command and the required headers:

- `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, for multithreaded WASM
- immutable caching for hashed assets, and `no-cache` for `sw.js`

Any static host that can set those headers works. One exception: Cloudflare Pages caps files at 25 MiB, and the ONNX Runtime WASM file is 26.9 MB. Canonical links and the sitemap use Netlify's `URL` variable, or `SITE_URL` elsewhere.

### CI/CD

The workflows are generated and kept in sync by [Heurix](https://github.com/Naveen-Boddepalli/heurix) (`hx`), configured in [`.heurix.toml`](.heurix.toml). Node's version comes from [`.nvmrc`](.nvmrc).

| Workflow | Runs on | What it does |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) · `test` | Push and PR to `main` | `npm ci`, lint, type-check and build, unit tests |
| [CI](.github/workflows/ci.yml) · `test-e2e` | Push and PR to `main` | The offline test in Google Chrome (WASM on GitHub's CPU runners); the speech model is cached between runs |
| [CI](.github/workflows/ci.yml) · `deploy` | After both test jobs | Netlify production deploy from `main`, preview deploys for PRs. Skipped until the `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` secrets are set |
| [Heurix](.github/workflows/heurix.yml) | Changes to workflows, `.heurix.toml`, `.nvmrc` or `package.json` | `hx check --security`: fails on drift between the workflows and the repo, or on workflow security issues |
| [Dependabot](.github/dependabot.yml) | Weekly | Updates npm packages and the SHA-pinned actions |

Docs-only changes (`docs/`, `launch/`, Markdown) skip CI. To change a workflow, edit `.heurix.toml` and run `hx generate`; hand edits survive regeneration when marked `# @heurix:preserve`. After adding an action, run `hx pin` to pin it to a commit SHA, and run `hx check --security` before pushing.

To deploy from CI instead of Netlify's own Git builds, add the two secrets (a personal access token from Netlify's user settings, and the site's ID), then stop builds in Netlify (**Site configuration → Build & deploy → Stop builds**) so it doesn't deploy twice.

## Roadmap

Done: the MVP, the editor, burned-in captions, speakers and translation, the PWA and launch site, and the gap check against the plan. See [plan.md](plan.md) for the details and the measurements.

Next:
- [ ] Measure on a Windows laptop with integrated graphics and on an Android phone
- [ ] A 20-clip real-world test set (noise, accents, phone calls, 5+ languages) run through `npm run bench`
- [ ] Speaker accuracy on 5 real interviews
- [ ] Test in Safari and Firefox, and check exported MP4s on iPhone, Android and social uploads
- [ ] Later: live microphone transcription, batch processing, local summaries and chapters

## Credits

Models run in your browser and are downloaded from Hugging Face on first use:

- [Whisper](https://github.com/openai/whisper) (MIT), ONNX exports by onnx-community
- [Silero VAD](https://github.com/snakers4/silero-vad) (MIT)
- [pyannote segmentation 3.0](https://huggingface.co/pyannote/segmentation-3.0) (MIT), ONNX export by onnx-community
- [WeSpeaker ResNet34-LM](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); ONNX export by onnx-community

Built with [Transformers.js](https://github.com/huggingface/transformers.js) and [ONNX Runtime Web](https://onnxruntime.ai/), [Mediabunny](https://mediabunny.dev/) (MPL 2.0) for reading and writing video, React and Vite. Caption fonts are Inter, Montserrat, Poppins, Anton, Bebas Neue, Bangers and Lora (SIL OFL 1.1, via Fontsource).

## License

Hushscribe is released under the [MIT License](LICENSE).

Third-party parts keep their own licences: Mediabunny is MPL 2.0, the WeSpeaker model is CC BY 4.0 (credit it if you redistribute it), and the caption fonts are SIL OFL 1.1. See [Credits](#credits).
