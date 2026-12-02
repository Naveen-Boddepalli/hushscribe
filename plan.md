# Plan: Free, private transcription and subtitle editor

**Working name:** Hushscribe ("hush" for private, "scribe" for transcription). Check the domain and trademark before launch.
**One line:** Drop in audio or video, get an accurate transcript, subtitles and styled burned-in captions in minutes. Everything runs in your browser. No upload, no signup, no minute limits, no watermark.

---

## 1. Why this, why now

| Paid tool | Price (approx.) | Pain point we remove |
| --- | --- | --- |
| Otter.ai Pro | $16.99/mo (1,200 min/mo cap, 90 min per recording) | Minute caps, cloud upload |
| Descript | ~$16/mo | Expensive if you only need transcripts |
| TurboScribe Unlimited | ~$10/mo | Paywall, cloud upload |
| MacWhisper | One-time licence, Mac only | Platform lock-in |
| CapCut Pro, Submagic, Captions app | Monthly subscriptions (check current prices) | Paywalled caption styles, watermarks, cloud upload |

- Whisper-class models now run in the browser on WebGPU at roughly 10× real time on a modern laptop (1 hour of audio in about 6 minutes; to be measured in M0).
- Each new user costs us close to nothing: the user's GPU does the work, and we host a static site.
- Free in-browser competitors (Whisper Web and similar demos) are tech demos: no editor, rough interface, weak exports.

**Who it's for:**
1. Creators who need subtitles and burned-in captions for YouTube, Reels and Shorts
2. Students transcribing lectures
3. Journalists, researchers, doctors and lawyers with audio they can't upload
4. Podcasters who need show notes

---

## 2. Product principles

1. **Nothing leaves the device.** Prove it: the app works offline after the first load.
2. **No account, no limits, no watermark.**
3. **Fast to first result.** Show text streaming in within 10 seconds of dropping a file.
4. **The editor is the product.** Transcription is now a commodity; fixing and exporting is where people spend their time.
5. **Degrade gracefully.** No WebGPU → slower WASM path with a smaller model, never a dead end.

---

## 3. Scope

### MVP (must have)
- Drag-and-drop audio or video (mp3, m4a, wav, mp4, mov, webm)
- Auto-detect the language, or let the user pick one
- Model picker with a sensible default chosen per device (see §5)
- Streaming transcript with progress and time remaining
- Segment-level timestamps, click a line to jump the player there
- Edit text inline
- Export TXT, SRT, VTT
- Projects saved locally and restored on reload
- Works offline after the first visit (PWA)

### v1 (next)
- Word-level timestamps and karaoke-style highlighting
- Speaker labels (diarization), renaming speakers
- Waveform timeline: drag subtitle edges, split and merge lines
- Subtitle styling rules: max characters per line, max lines, min/max duration
- Find and replace, a custom vocabulary list (names, jargon)
- Translate to English (Whisper's built-in translate task)
- Export DOCX, JSON, and Markdown with timestamps

### v1: Burned-in captions (for Reels, Shorts and TikTok)
- **Burn captions into the video** and export an MP4, with no watermark
- **Live preview** of captions over the video while editing
- **Caption styles:** font, size, colour, outline, shadow, background box, position (top, middle, bottom, or drag anywhere)
- **Animated word highlight:** the current word changes colour or scales up, using the word timestamps
- **Presets:** 5–8 ready-made styles (clean, bold creator style, karaoke, minimal, boxed), plus saving your own
- **Layout:** 1–3 words per caption for short-form, full lines for long-form
- **Aspect ratios:** keep the original, or crop/pad to 9:16, 1:1 or 16:9
- **Also export ASS** (styled subtitle file) for editors that support it

### Later
- Live microphone transcription
- Emoji and keyword auto-highlighting in captions
- AI summary and chapters, using the user's own API key or a small local model
- Batch processing of many files
- Sync projects through the user's own Google Drive

### Out of scope
- Accounts, servers that touch user audio, team workspaces, meeting bots

---

## 4. Architecture

```
Browser tab
├── UI (React + TypeScript, Vite)
│   ├── Dropzone, player, transcript editor, waveform timeline
│   └── Export module (TXT / SRT / VTT / DOCX / JSON)
├── Audio pipeline (Web Worker)
│   ├── Decode: Web Audio decodeAudioData → fallback ffmpeg.wasm for video and odd codecs
│   ├── Resample to 16 kHz mono Float32
│   └── VAD (Silero, ONNX) → speech chunks of ≤30 s with small overlap
├── ASR worker (Web Worker)
│   ├── Transformers.js pipeline("automatic-speech-recognition")
│   ├── Device: WebGPU, fallback to WASM
│   └── Streams partial results back over postMessage
├── Diarization worker (v1)
│   └── pyannote segmentation (ONNX) + speaker embedding clustering
├── Caption render worker (v1)
│   ├── Preview: captions drawn on a canvas layered over the <video> element
│   ├── Export (primary): WebCodecs decode → draw frame + captions on OffscreenCanvas
│   │   → WebCodecs encode (hardware H.264) → mp4-muxer; audio track copied through
│   └── Export (fallback): ffmpeg.wasm with an ASS subtitle file rendered by libass
└── Storage
    ├── Models: Cache API (Transformers.js caches automatically)
    ├── Projects and transcripts: IndexedDB
    └── Large media: OPFS (Origin Private File System)

Hosting: Vercel (static), with COOP/COEP headers for SharedArrayBuffer
```

**Key decisions**
- **Transformers.js** over raw onnxruntime-web: handles tokenisation, chunking and caching for us.
- **VAD-based chunking** instead of fixed 30-second windows: fewer cut-off words and fewer hallucinations on silence.
- **All heavy work in Web Workers** so the UI never freezes.
- **WebCodecs for burned-in captions** over ffmpeg.wasm as the main path: it uses the device's hardware video encoder, so it's far faster and lighter on memory. ffmpeg.wasm stays as a fallback for browsers without WebCodecs encoding.
- **One caption renderer for preview and export:** the same canvas drawing code runs in both, so what you see is exactly what you get.
- **Fonts bundled with the app** (open-licence fonts such as Google Fonts under OFL), so rendering works offline and looks the same on every device.
- **Cross-origin isolation headers** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) are needed for multithreaded WASM. Every third-party asset must be self-hosted or CORP-enabled.

---

## 5. Model strategy

Sizes and speeds are estimates. Measure them in M0.

| Tier | Model | Download (approx.) | When to use |
| --- | --- | --- | --- |
| Fast | whisper-base (quantised) | ~80 MB | Phones, no WebGPU, quick drafts |
| Balanced | whisper-small (quantised) | ~250 MB | Mid-range laptops, default on WASM |
| Best | whisper-large-v3-turbo (fp16 / q4) | ~500–800 MB | Default when WebGPU is available |
| Option | Parakeet TDT 0.6B v3 | ~600 MB | European languages, very fast; check the browser runtime |

**Auto-pick logic:**
1. WebGPU adapter available and `navigator.deviceMemory ≥ 8` → Best
2. WebGPU available, less memory → Balanced
3. No WebGPU → Fast on WASM, with an option to try Balanced

Always show the download size before fetching, and allow cancelling.

**Languages:** Whisper is strong in English and major European languages and weaker in many Indian languages. Test Hindi, Telugu and Tamil early, and be honest in the UI about quality per language.

---

## 6. Milestones

| Milestone | Length | Outcome | Done when |
| --- | --- | --- | --- |
| **M0 Spike** | 2–3 days | Prove the core is fast enough | Turbo transcribes a 10-minute file on WebGPU; real-time factor measured on 3 devices (M-series Mac, Windows laptop with integrated GPU, Android phone) |
| **M1 MVP** | 1–2 weeks | Drop file → transcript → SRT | All MVP items in §3; a 1-hour file completes without crashing the tab |
| **M2 Editor** | 1–2 weeks | Fixing subtitles is pleasant | Waveform timeline, word timestamps, split/merge, subtitle rules |
| **M3 Burned-in captions** | 2 weeks | Creators can export a captioned Reel | Styled live preview, 5+ presets, animated word highlight, MP4 export with no watermark; a 60-second 1080p vertical video exports in under 1 minute on an M-series Mac |
| **M4 Speakers + translate** | 1 week | Interviews and podcasts work well | Speaker labels within acceptable accuracy on 5 test interviews |
| **M5 Polish + launch** | 1 week | Public launch | PWA offline test passes, landing page, SEO pages, launch posts |

---

## 7. Quality bar and testing

- **Test set:** 20 clips covering clean speech, noisy rooms, phone calls, music in the background, accents, and 5+ languages.
- **Accuracy:** track word error rate (WER) per model against reference transcripts.
- **Speed:** real-time factor per model per device class.
- **Memory:** a 2-hour file must not crash the tab. Process in chunks, never hold full decoded video in memory.
- **Hallucinations:** detect repeated lines and text over silent stretches. Drop or flag them.
- **Privacy check:** automated test asserting zero network requests after models are cached.
- **Caption export:** preview and exported MP4 match frame for frame; audio stays in sync; output plays on iPhone, Android, Instagram, YouTube and TikTok uploads.
- **Export speed:** time per minute of 1080p video, per device class.

---

## 8. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Slow on low-end devices | Users leave | Auto-pick a smaller model; show time remaining honestly |
| Large model download on first visit | Drop-off before first result | Start with the Fast model for a preview, upgrade in the background |
| Tab crashes on long files | Lost work | Chunked processing; save partial transcripts to IndexedDB as they arrive |
| Safari / Firefox WebGPU gaps | Fewer users on the fast path | WASM fallback; test each release on all three browsers |
| Whisper hallucinations on silence | Bad subtitles | VAD gating, repetition filter |
| Model licences | Legal trouble | Whisper (MIT), Silero VAD (MIT), pyannote segmentation (MIT), Parakeet (CC-BY-4.0, needs attribution). Check every model before shipping |
| ffmpeg.wasm licence | GPL obligations | Use an LGPL build, or keep the app open source |
| Slow or failing video export | Creators give up | WebCodecs hardware encoding first; show progress; fall back to ffmpeg.wasm; cap resolution at 1080p in v1 |
| WebCodecs gaps (older Safari, Firefox) | Export unavailable for some users | Detect support up front; offer the ffmpeg.wasm path or SRT/ASS export instead |
| Memory on long or 4K videos | Tab crashes | Stream frames through the encoder instead of loading the whole video; warn above 10 minutes of 4K |
| Font licences | Legal trouble | Only bundle OFL or Apache-licensed fonts |

---

## 9. Launch and growth

- **SEO pages:** "free transcription no upload", "mp4 to srt free", "transcribe audio offline", "add captions to video free no watermark", "auto captions for Reels", one page per language.
- **Launch posts:** Show HN (it's a real tool), r/SideProject, r/selfhosted, r/podcasting, r/youtubers, Product Hunt, Indie Hackers, Peerlist.
- **Hook:** a short video of the app working with Wi-Fi turned off, captioned by the app itself.
- **Creator loop:** every captioned Reel made with the tool is a demo. An optional, off-by-default "made with" credit in the video description, never a watermark.
- **Tie-in:** link from the "The Code Is Free Now" article as the worked example.

**Metrics to watch:** files transcribed per week, completion rate (started → exported), time to first text, share of users on WebGPU, and return visitors.

---

## 10. Sustainability (keeping it free)

- Static hosting on Vercel Hobby; models served from the Hugging Face CDN
- Donations through GitHub Sponsors or Buy Me a Coffee
- Optional later: a paid desktop build or a team add-on. Never a cap on the free web app.

---

## 11. Open questions

1. Open source from day one, or after launch? *Licence chosen: MIT (`LICENSE`). Making the repo public is still your call.*
2. Which languages matter most for the first users? (Decides the default model and test set.)
3. Framework: React or Svelte? (React has more ready-made editor and waveform components.)
4. Serve models from Hugging Face, or mirror them on our own CDN for reliability?

---

## 12. First week task list

- [x] Scaffold Vite + React + TypeScript with COOP/COEP headers (`vercel.json`; dev and preview servers send them too). Deployed on Vercel: see the hosting note below.
- [x] ASR worker: Transformers.js v4 + Whisper in a Web Worker, WebGPU with WASM fallback
- [x] Switch to WebGPU + large-v3-turbo, log the real-time factor (first number below)
- [x] Audio decode + resample to 16 kHz mono. Now streamed with Mediabunny + WebCodecs (see the gap check below), with Web Audio as the fallback; ffmpeg.wasm turned out not to be needed
- [x] Silero VAD chunking (`onnx-community/silero-vad`, 2.2 MB, WASM in the ASR worker). Speech regions are grouped into ≤28 s chunks and silence is never sent to Whisper. Batched as 16 parallel streams: ~1.1 s for a 4:39 file. The energy splitter remains as a fallback if the VAD model can't load
- [x] Stream partial results into a transcript view (click a time to seek, edit inline, live captions on video)
- [x] SRT, VTT and TXT export (unit tested)
- [ ] Measure on 3 devices and write the numbers into this plan (1 of 3 done: all three tiers on the Mac below; the other two need the deployed site and real hardware)
- [x] Caption spike: WebCodecs re-encode with captions drawn into every frame (Mediabunny for demux/encode/mux, one shared canvas renderer in `src/lib/captions.ts`). A 60 s 1080×1920 30 fps video exports in **~9 s** on the Mac (M3 target: under 60 s). Output is H.264 High + AAC copied through, durations match. Shipped as a beta "MP4 with captions" export on video projects

**Also done beyond the list:** projects saved in IndexedDB and restored on reload, resume after stop or crash, language auto-detection, repeated-line hallucination filter, offline PWA (service worker + manifest), model picker with real download sizes.

### M2 Editor progress (started 2026-12-01)

- [x] **Word timestamps:** the `_timestamped` Whisper exports (same download size) with `return_timestamps: 'word'`. Words are grouped into lines by sentence, pause, and the subtitle rules, so lines come out subtitle-sized. Word timings follow text edits (unchanged words keep their times, new ones are interpolated)
- [x] **Split / merge / delete** with undo and redo: Enter splits at the cursor (snapping to a word boundary), Backspace at the start of a line joins it to the line above, Delete at the end pulls the next line up; row buttons for join and delete; ⌘Z / ⇧⌘Z
- [x] **Subtitle rules:** per-project characters per line, lines per subtitle, min/max time on screen, reading speed. Lines that break them are flagged; "Fix lines" splits overlong lines and gives quick lines more time from the surrounding silence (one undoable step). SRT/VTT exports break lines in a balanced way
- [x] **Waveform timeline:** peaks stored with the project (100/s, ~360 KB per hour). Drag a line's edges to retime it, drag the middle to move it, click to seek, zoom with buttons or ⌘/Ctrl + scroll, "Fit" for the whole file. Lines that break the rules are outlined
- [x] **Karaoke highlight** of the spoken word in the transcript (CSS Custom Highlight API, no DOM changes)
- [x] **Find and replace** (⌘F), with in-place highlights and one-step "Replace all"
- [x] Edges snap to word boundaries and neighbouring lines (Alt drags freely); keyboard nudging on a focused timeline line; long transcripts skip layout for rows out of view (`content-visibility`), which covers the need for a virtualised list

### M3 Burned-in captions progress (started 2026-12-01)

- [x] **Live preview:** the video plays on a canvas framed to the export shape, with captions drawn by the same renderer as the export. Drag the caption to place it; click elsewhere to play or pause
- [x] **Styles:** font (7 bundled OFL fonts: Inter, Montserrat, Poppins, Anton, Bebas Neue, Bangers, Lora), weight, size, ALL CAPS, text colour, outline, shadow, background box, line width, top/middle/bottom or drag anywhere. Stored per project
- [x] **Animated word highlight** from the word timings: colour, pop (colour + grow, eased over 0.1 s), or a box behind the word
- [x] **Presets:** Clean, Bold creator, Karaoke, Minimal, Boxed, Punch, Highlighter, Comic, plus saving your own (kept in this browser)
- [x] **Layout:** whole lines, or 1, 2, 3 or up to 5 words per caption (groups end early at punctuation and stay up until the next one, so nothing flickers)
- [x] **Video shape:** original, 9:16, 1:1, 4:5 or 16:9, by cropping (with a slider for which part to keep) or fitting with black bars or a blurred fill. Exports are capped at 1080p
- [x] **MP4 export** with the chosen style and shape, no watermark, with a Cancel button. A 60 s 1080×1920 clip exports in ~12 s with the Bold creator preset; landscape 16:9 with blurred fill in ~21 s (hidden browser pane, so likely lower bounds). Target was under 60 s
- [x] **ASS export** with matching font, colours, outline, box and position; the highlighted word is written as one event per word
- [ ] Not yet: playback checks of exported files on iPhone, Android and social uploads, testing in Safari and Firefox, emoji/keyword highlighting (Later). **Decided against** the ffmpeg.wasm export fallback: current Chrome, Edge, Safari and Firefox all ship WebCodecs, and a ~30 MB GPL/LGPL download for the rest isn't worth it. Browsers that can't encode get a clear message and the ASS export

### M4 Speakers + translate progress (started 2026-12-01)

- [x] **Speaker labels** with pyannote segmentation 3.0 (MIT, 6 MB) + WeSpeaker ResNet34-LM voice prints (CC BY 4.0, 26 MB, attributed in the app and README). 10 s windows every 5 s; average-linkage clustering on cosine distance (threshold 0.4) where two voices heard in the same window can never merge; clusters with under 5% of the speech fold into the nearest one. Each word gets the most active speaker; lines split where the speaker changes; runs under 0.5 s are folded into neighbours
- [x] **Speaker editing:** "Find speakers" (detect, or pick 2–6), rename, merge ("same person"), reassign a single line or add a new speaker from the transcript, all undoable. Speaker colours on the transcript and the timeline
- [x] **Exports with speakers:** TXT as one paragraph per turn ("Name (0:12)"), SRT names the speaker at each turn, VTT uses `<v Name>` voice spans
- [x] **Translate to English** with Whisper's `translate` task: an "Output" choice on the start screen, or "Make an English version" on a finished non-English project (a new project, same recording). large-v3-turbo can't translate, so Best falls back to Balanced (Whisper small) for translation
- [x] Speaker colours and names in burned-in captions, the preview and ASS (the ASS actor field names the speaker too)
- [ ] Not yet: the acceptance test on **5 real interviews** (only synthetic voices so far, below; needs recordings you have the rights to), overlapping speech shown as two speakers (each word gets one)

**Speaker test (synthetic, macOS voices, 2026-12-01):** a 1:31 two-voice interview (17 turns) has 3.0% speaker error; a 1:46 three-voice interview with a phone-in caller (20 turns) has 3.7% error, and 33 of 36 transcript lines get the right speaker. The misses are the caller's first 4 s and her 2-word reply, where the segmentation model hears two similar female voices as one. Finding speakers takes ~4 s for 1:46 on the Mac with voice prints on WebGPU (~400 ms per print on WASM, ~95 ms on WebGPU, so roughly 2–3 minutes per hour of audio on WebGPU). Clean TTS voices are easy; real recordings with crosstalk and room noise will do worse, so measure on real interviews before promising accuracy.

**Translation test:** a 15 s French clip. Whisper base gets the gist but flips meaning in places ("it's no longer private"); Whisper small is accurate ("Your recordings never leave your device, it is more private").

### M5 Polish + launch progress (started 2026-12-01)

- [x] **Static site** built by a Vite plugin (`site/`): landing page at `/`, the five search pages from §9, a page for each of 23 languages (with honest quality notes, e.g. Hindi needs Best), privacy, 404, `sitemap.xml` and `robots.txt`. Plain HTML and CSS, no scripts and no web fonts, so pages load instantly and crawlers read everything. Canonical links and share tags use `SITE_URL`, else Vercel's `VERCEL_PROJECT_PRODUCTION_URL`. **The app moved to `/app/`**
- [x] **PWA:** PNG icons (192, 512, maskable, Apple touch) and a 1200×630 share image, rendered from the logo by `npm run images`. The service worker is generated per build with the exact file list (~29 MB, mostly the ONNX Runtime WASM). It stores the whole app on the first visit and reuses unchanged files from the previous release. New releases install in the background and the app shows "A new version is ready · Reload" instead of swapping code mid-transcription
- [x] **Error boundary:** a crash shows Reload / Try to continue instead of a blank page
- [x] **Privacy check (§7), automated:** `npm run test:e2e` builds and serves the app, then runs these steps in Chrome:
  - transcribes a clip online, so the models get cached
  - stops the server, turns the network off and reloads
  - transcribes again, failing unless every request is answered by the service worker
  
  Passes: the offline run makes 12 requests and all of them come from the device. A deliberate leak, a fetch to Hugging Face from both the page and a worker, makes it fail, so the check is real
- [x] **Launch kit** in `launch/`:
  - a draft post for each site in §9
  - the Wi-Fi-off hook video shot list
  - a pre-launch checklist
  
  The code is MIT-licensed. The posts only say "open source" in the lines marked for a public repo
- [ ] Not yet, needs you:
  - pick a custom domain for the Vercel project (optional)
  - make the repo public (it already has the MIT licence), if you want it open
  - test on a Windows laptop and an Android phone
  - record the hook video
  - submit the sitemap in Search Console
  - post

### Gap check against the plan (2026-12-01)

Went through §3–§9 item by item after M5. These were missing or partial, and are now done:

- **Exports DOCX, JSON and Markdown** (§3 v1):
  - DOCX and Markdown have one paragraph per speaker turn or pause, each starting with a timestamp and the speaker.
  - JSON holds everything, including word timings.
  - The DOCX is written by a tiny built-in ZIP writer, so there's no new dependency. macOS `textutil` reads it.
- **Custom vocabulary** (§3 v1): names and jargon on the start screen are given to Whisper as a previous-text prompt (`<|startofprev|>`), which Transformers.js doesn't expose, so the worker builds the start tokens itself.
  - Test clip: "Siobhan Kowalczyk", "Qwenzor", "Hushscribe".
  - Without the list, Fast wrote "Sia Bhankowalkzik… Quinzapai line… her scribe".
  - With it, both Fast and Balanced got all three right, and word timings stayed intact.
- **Streaming decode** (§4 architecture, §7 memory):
  - Audio is read in pieces with Mediabunny, mixed to mono and resampled 30 s at a time (native resampler, 0.25 s overlap).
  - Only the 16 kHz result is kept: about 460 MB for 2 hours, instead of the whole file plus its full-rate audio.
  - It matches the old Web Audio path (correlation 0.996–1.0, no offset, no seams at block edges) on m4a, wav, 48 kHz stereo AAC and 44.1 kHz stereo wav.
  - It also opens WebM/Opus and MKV. Web Audio stays as the fallback.
- **Speaker colours and names in captions** (M4 leftover), **snapping, nudging and long-list speed** (M2 leftovers): see those sections.
- **Benchmark** (§7):
  - `npm run bench -- <folder>` runs every clip that has a `.txt` reference through each model in Chrome.
  - It prints word error rate (substitutions / deletions / insertions) and speed, and saves JSON.
  - It's ready for the 20-clip test set once real clips exist.
- **Creator loop** (§9): after an MP4 export, "Copy a credit line (optional)" copies a line for the post's description. Nothing is added to the video.

**Benchmark run** (`long.m4a`, 4:39 of clean synthetic English, 774 words; headless Chrome on WebGPU, so speeds are lower than a focused tab):

| Model | WER | Errors (sub / del / ins) | Speed |
| --- | --- | --- | --- |
| Fast (Whisper base) | 1.4% | 10 / 0 / 1 | 6.2× |
| Balanced (Whisper small) | 0.3% | 2 / 0 / 0 | 3.1× |
| Best (large-v3 turbo) | 0.1% | 1 / 0 / 0 | 3.7× |

**1-hour file (M1 acceptance):**
- The file: a 60:30 AAC file (the clip above repeated 13 times, 11 MB).
- Result: it completed in one go without crashing the tab, using the streaming decoder and Fast on WebGPU.
- Speed: **8.9×** real time, so the hour took about 6.8 minutes.
- Accuracy: **1.3% WER** over 10,062 words. All errors were substitutions, and no text was lost or repeated across chunk boundaries.

**Still open, and needs you:**
- the 20-clip real-world test set
- 5 real interviews for speaker accuracy
- Windows and Android devices
- playback checks on phones and social apps
- Safari and Firefox testing
- the launch items in M5

### Measurements so far

Device 1: Mac (16 GB, Chrome-based, WebGPU with shader-f16). Clip: 4:39 of clean synthetic English speech (macOS `say`), with Silero VAD chunking, measured 2026-11-30. Speed counts transcription only, after the model has loaded. The browser pane was hidden during the runs, so these may be throttled lower bounds.

| Model | Download | Speed | WER on the clip |
| --- | --- | --- | --- |
| Fast: whisper-base (fp32 encoder, q4 decoder) | 209 MB | **11.4×** real time (4:39 in 24 s) | 0.5% |
| Balanced: whisper-small (q4) | 302 MB | **5.6×** (4:39 in 50 s) | 0.0% |
| Best: large-v3-turbo (q4f16) | 566 MB | **4.8×** (4:39 in 58 s) | 0.1% |

| Other steps (same Mac) | Time |
| --- | --- |
| Silero VAD, batched 16 streams | ~1.1 s for 4:39 (≈15 s per hour of audio) |
| Burned-in captions, 60 s 1080×1920 30 fps H.264 (spike style) | ~9 s |
| Same with the Bold creator preset (3-word captions, pop highlight) | ~12 s |
| Same clip to 16:9 with blurred fill (Karaoke preset) | ~21 s |

Turbo at ~5× is still below the 10× estimate in §1; re-measure in a focused, visible tab before changing that claim. Clean TTS audio makes every model look perfect, so WER on real recordings (noise, accents, crosstalk) is still unmeasured.

**Devices 2 and 3 still to do** (a Windows laptop with integrated GPU and an Android phone, per the M0 milestone in §6). They need the deployed site: open it, transcribe the same clip, and copy the speed line the app shows when it finishes ("4:39 of audio in 0:58 (4.8× real time) · model on WebGPU").

### Findings

- **Transformers.js has no Whisper language detection.** With no language set it silently assumes English. We now detect it ourselves (one decoder step over the language tokens) on the first chunk with speech; tested on English, Hindi and French clips.
- **Hindi on Whisper base comes out in Urdu script.** Language detection is right, the transcript script is wrong. Test small and turbo on Hindi, Telugu and Tamil before promising Indian-language support (§5).
- **Library download totals are wrong for non-default dtypes** (it counts the 2.5 GB fp32 encoder it never downloads). We sum only the files actually fetched.
- **Word timestamps need the `_timestamped` model exports** (they also output cross-attention). File sizes match the plain exports, but anyone who cached the old ones downloads once more.
- **Hosting: Vercel Hobby** (decided 2026-12-01, replacing Netlify). Netlify's free plan injects a "Powered by Netlify" badge that can't be hidden. Vercel Hobby has no badge, takes custom headers and the 26.9 MB WASM file, and gives 100 GB a month (a first visit is about 7 MB compressed). Hobby is for non-commercial use only: revisit if Hushscribe ever charges or takes sponsorship. Cloudflare Pages is still ruled out by its 25 MiB per-file limit. Build settings and headers live in `vercel.json`; Vercel builds and deploys from Git on every push to `main` (CI runs the tests, but doesn't gate the deploy).
