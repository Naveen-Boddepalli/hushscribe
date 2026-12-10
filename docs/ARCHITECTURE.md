# Architecture

Hushscribe has no backend. The build is a folder of static files, and everything that touches the user's media happens in their browser tab: decoding, speech recognition, speaker detection, editing, and encoding captioned video. This page is a map for contributors. For setup and workflow, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Two surfaces, one origin

| Path | What it is | Source |
| --- | --- | --- |
| `/`, `/transcribe/…`, `/privacy/` | Static landing, language and privacy pages, plus `sitemap.xml` and `robots.txt` | `site/` (a Vite plugin) |
| `/app/` | The React app | `app/index.html` → `src/main.tsx` |
| `/404.html` | Shown by the host for any unknown address (open it directly in dev) | `site/` (`NOT_FOUND` in `content.ts`) |
| `/sw.js` | Service worker that stores the app for offline use | `site/sw.template.js` |

`site/plugin.ts` renders the static pages at build time (and serves them in dev), and writes `sw.js` with the list of files in this build. The service worker's cache name changes whenever any file does, so a new deploy shows the "update available" banner. It's only registered in production builds (`src/lib/offline.ts`).

Both `vite.config.ts` and `vercel.json` send cross-origin isolation headers (COOP and COEP). Without them the browser won't allow `SharedArrayBuffer`, which multithreaded WASM needs.

## The app

```text
src/main.tsx              mounts App, error boundary, update banner, toasts
src/App.tsx               projects, the current job, undo history, playback time
  components/             start screen, transcript editor, timeline, caption stage, panels
  lib/                    plain TypeScript: no React, unit-tested in Node
  workers/                speech, voice activity and speaker models, off the main thread
```

`App.tsx` owns the state. Components get data and callbacks as props and stay thin. Logic that can be written without the DOM lives in `src/lib/` so it can be unit-tested: transcript edits (`edit.ts`), subtitle rules (`rules.ts`, `wrap.ts`), word grouping (`words.ts`), speaker clustering (`diarize.ts`, `speakers.ts`) and every export format (`export.ts`, `ass.ts`, `zip.ts`).

## Transcribing a file

1. **Decode.** `decodeToMono16k` (`src/lib/audio.ts`) turns the file into 16 kHz mono samples. It streams through [Mediabunny](https://mediabunny.dev/) in blocks so long recordings don't fill memory, and falls back to the Web Audio API for formats Mediabunny can't read. `peaks.ts` computes the waveform for the timeline.
2. **Load the model.** `Transcriber` (`src/lib/transcriber.ts`) starts `src/workers/asr.worker.ts` on first use. The worker loads Whisper through [Transformers.js](https://github.com/huggingface/transformers.js) with the model, device and precision chosen in `src/lib/models.ts`: WebGPU when the browser has it, WASM otherwise, and a size that fits the device's memory.
3. **Find speech.** Silero VAD (`src/workers/vad.ts`) scores the audio, and `chunkBySpeech` (`src/lib/vad.ts`) cuts it into chunks of speech, skipping silence. If VAD fails, `chunkAudio` (`src/lib/chunk.ts`) splits by loudness instead.
4. **Recognise.** With the language set to auto, `detectLanguage` (`src/lib/language.ts`) runs once on the first chunk. Then each chunk goes through Whisper with word timestamps, prompted with the user's custom words (`vocabulary.ts`). Words are grouped into subtitle-sized lines (`groupWords` in `words.ts`), and text repeated across chunk edges is dropped (`dropRepeats` in `segments.ts`).
5. **Stream and save.** The worker posts lines back as each chunk finishes. `App.tsx` adds them and saves the project to IndexedDB shortly after each change, and when the tab is hidden. An interrupted job resumes from where it stopped.

Worker messages are typed as discriminated unions in `src/workers/protocol.ts`.

### Instant (Moonshine)

The Instant model is [Moonshine](https://huggingface.co/UsefulSensors/moonshine-base) base. Whisper pads every chunk to 30 seconds; Moonshine reads only the audio it's given, which makes it quick on short phrases and on the CPU. It returns text only, English only, with no timestamps, so the worker handles it differently (`family: 'moonshine'` in `models.ts`):
- **Chunks** are phrase-sized, at most 12 s, splitting at short pauses.
- **Word times** come from `spreadWords` (`src/lib/spread.ts`). Each chunk's text is shared out over the stretches Silero heard as speech, by word length, so pauses fall between words rather than inside them. On the test clip they land within 0.3 s of Whisper's own.
- **Confidence** is measured the same way as for Whisper, over Moonshine's whole vocabulary less its special tokens.
- **Language detection and custom words** are skipped, since Moonshine supports neither.

`modelForTask` uses Fast (Whisper base) instead whenever the job isn't English transcription.

Other models were considered:
- **Parakeet CTC:** writes no punctuation or capitals.
- **Cohere Transcribe 2:** has word timestamps and 14 languages, but Transformers.js doesn't support it yet.
- **The older Cohere model:** its encoder is 1.4 GB or more.

## Finding speakers

`Diarizer` (`src/lib/diarizer.ts`) runs `src/workers/diarize.worker.ts`:

1. pyannote segmentation 3.0 (WASM) looks at 10-second windows with a 5-second step and marks who is speaking in each frame (`decodeWindow`, `localSpeakers`).
2. WeSpeaker (WebGPU, falling back to WASM) turns each local speaker's audio into a voice print.
3. Voice prints are clustered across windows into speakers (`cluster`), and per-frame activity is built (`aggregate`).
4. Back on the main thread, `applyDiarization` (`src/lib/speakers.ts`) gives each line its speaker.

The worker only runs the models; the window, clustering and assignment maths is plain code in `src/lib/diarize.ts`, with unit tests.

## Translating a transcript

"Translate…" on a finished transcript opens `TranslateDialog.tsx`. `src/lib/translate.ts` translates every line on its own and `translatedSegments` puts the new text back on the same times and speakers. Word times are spread evenly over each line, so the caption highlight still moves. The result is saved as a new project with `translatedFrom` set to the spoken language. It's marked complete, so Whisper never runs on it, and "Make an English version" is hidden for it.

`planTranslation` picks the engine for a language pair:

1. **The browser's Translator API** (desktop Chrome and Edge), when `Translator.availability()` knows the pair. `Translator.create()` may download a language pack, which the browser only does during a user gesture, so it's called straight from the click. If the browser reports no download progress for 30 seconds, the dialog offers Opus-MT instead.
2. **Opus-MT** in `src/workers/translate.worker.ts` (Transformers.js, WASM, 8-bit, batches of 8 lines). `opusRoute` uses a direct model when one exists, otherwise two models through English. Multi-target models get the sentence-initial `>>id<<` token they need (Chinese, Arabic, and Portuguese through the Romance model).
3. Otherwise the language is listed but can't be started, and the dialog says why.

## Word confidence

Each word carries how sure Whisper was of it (`Word.confidence`, 0–1). The ASR worker passes Whisper a small logits processor (`TokenProbabilities` in `src/workers/asr.worker.ts`) that does nothing to the scores. It only records, for each text token decoding picks, its probability among text tokens. That is taken before the timestamp rules run, as openai-whisper does. Decoding is greedy, so the chosen token is the top one. `wordConfidence` (`src/lib/confidence.ts`) then lines the tokens up with Whisper's words by their position in the decoded text, and gives each word the mean of the tokens that spell it.

Words under 0.6 are underlined with the CSS Custom Highlight API, so the editable text stays plain. F8 and the header chip step through them. Each is selected without its punctuation, so typing replaces just the word, and the player plays it with a little either side. Marking a word right sets it to 1, undoably. Editing keeps a word's confidence only while it's spelled exactly the same (`retextWords`), so a fixed word stops being marked. Translations and words typed by hand have none. On a clear recording most words come back above 0.9; names Whisper hasn't heard tend to fall near or below the line.

## Live transcription

The start screen and ⌘K can transcribe the microphone or a shared tab as it happens. The project is made when recording starts, and lines are added to it as they're heard, so the editor, timeline and panels work as usual meanwhile.

- **Capture** (`src/lib/liveCapture.ts`). `openSource` asks for the microphone (`getUserMedia`) or a tab with its sound (`getDisplayMedia`, which refuses a share with no audio). `LiveCapture` taps the sound twice. MediaRecorder keeps a full-quality recording, with the tab's picture if there is one. A small AudioWorklet, loaded from a Blob URL, sends the samples to the page, where `Resampler` averages them down to 16 kHz mono for Whisper. Samples already transcribed are dropped, so a long session doesn't fill memory.
- **Phrases** (`src/lib/live.ts`, `src/lib/liveSession.ts`). Every 250 ms the session measures the audio not yet sent in 20 ms frames. `planCut` ends a window halfway through the first 0.5 s pause after some speech, cuts one that runs past 8 s at its quietest point, and skips silence. "Quiet" is three times the noise floor over the last 30 s. Each window goes to the same ASR worker as a file (Silero, then Whisper), one at a time; its lines are moved onto the recording's timeline with `shiftSegments`. A language detected from the first phrase is kept. If Whisper is slower than speech, audio waits and the panel says how far behind it is.
- **Stopping** transcribes whatever is left in one go, then `remux` (`src/lib/remux.ts`) copies the recording through Mediabunny. MediaRecorder's WebM has no length or seek index, and the copy adds both without re-encoding. The result becomes the project's media. Closing the page mid-recording asks first, since the sound is only saved when you stop. A project left that way keeps its text and says so.

## Editing by text

Cutting changes the recording, not the transcript. `Project.cuts` holds sorted, merged time ranges (`src/lib/cuts.ts`). Every line keeps its words, so a cut can be put back, and undo and redo cover cuts and text together (`History` stores both).

- **Choosing what to cut.** `toggleCut` maps the selected characters of a line to its words with `wordOffsets`. Cutting a word takes it from its start to the next word's start, so the pause after it goes too. Cutting to the end of a line runs to the next line's start. When every chosen word is already cut, the same action puts it back. `pauseCuts` trims every pause over a second down to 0.4 s, using word timings.
- **Showing it.** Cut words get a strike-through with the CSS Custom Highlight API (`::highlight(cut)`), like the karaoke word, so the editable text stays plain. Fully cut lines get a class, and the timeline shades cut ranges.
- **Playing it.** `useSkipCuts` checks every animation frame while playing and jumps to the end of a cut it plays into. A cut you seek into on purpose plays.
- **Exporting it.** `cutSegments` drops cut words, leaves out lines that are entirely cut, and moves every time to the edited timeline (`toEdited`). Subtitles, documents and burned captions use it. `renderMedia` (`src/lib/burn.ts`) uses Mediabunny's `process` hooks. Frames inside a cut are dropped and the rest are re-stamped. Audio samples are trimmed to the frame with `keptSlices` and `AudioSample.trim`, with a 4 ms fade at each join so it doesn't click. The same function renders the captioned MP4, the edited video without captions, and edited audio as M4A (AAC, or Opus where there's no AAC encoder). Without cuts, a video's audio is still copied through untouched.

## Summary and chapters

The Summary tab (`SummaryPanel.tsx`) calls `summarize` in `src/lib/summarize.ts`. The result is stored on the project as `summary` and is copied, renamed or saved as Markdown from there.

1. **Chapters** (recordings of 2 minutes or more, `src/lib/chapters.ts`). Each line gets a sentence embedding in `src/workers/text.worker.ts`: MiniLM for English, the multilingual MiniLM otherwise. For every gap between lines, the speech up to 30–120 s on each side is compared. Cuts go where similarity dips deepest (TextTiling depth scores), nudged towards long pauses and kept a minimum length apart. That gives 3 to 12 chapters, about one per 4–5 minutes, starting at 0:00 as YouTube needs.
2. **Writing** is map-reduce, so long recordings fit small models: each chapter is summarized (`sampleText` keeps evenly spaced lines when a chapter is too long for one request), titled from its summary, and the chapter summaries are summarized again into the summary and key points. `planSummary` picks the writer:
   - the browser's **Summarizer API** (Chrome on a computer), created during the click in case its model has to download. If it reports no progress for 30 seconds, the panel offers the local model;
   - **Qwen2.5 0.5B Instruct** on WebGPU in the text worker (4-bit weights with fp32 activations, since Qwen2.5 overflows in fp16; greedy decoding);
   - with neither, no summary: `keywordTitles` names chapters by the words that set each apart from the others (TF-IDF).

## Captions and video export

The caption preview and the MP4 export are drawn by the same code, so the export matches the preview exactly:

- `frameGeometry` and `drawFrame` (`src/lib/frame.ts`) crop or pad the video to the chosen shape (9:16, 1:1, 4:5, 16:9).
- `buildCues` (`src/lib/cues.ts`) splits lines into on-screen captions of 1 to 5 words.
- `layoutCaption` and `drawCaption` (`src/lib/captions.ts`) draw a caption, with the word highlight, onto any 2D canvas.

`CaptionStage.tsx` calls these on a canvas over the `<video>` for the live preview. `renderMedia` (`src/lib/burn.ts`) calls them on an `OffscreenCanvas` for every frame and encodes the result with WebCodecs and Mediabunny. `canBurn` checks for an H.264 encoder first; if there isn't one, the app offers the ASS subtitle export instead. Mediabunny and `burn.ts` are imported only when needed, to keep the first load small.

Caption fonts are bundled from Fontsource (`src/lib/fonts.ts`), so export never needs the network.

## Media controls

`connectMediaSession` (`src/lib/mediaSession.ts`) hands the open project's `<audio>` or `<video>` to the Media Session API, so media keys, headset buttons, the lock screen and the system's now-playing controls work. `App.tsx` connects it when a project's media loads and disconnects when it closes. Play, pause, stop and seeking act on the element. Previous and next track jump between transcript lines (`lineTarget`; "previous" restarts the current line unless it began under 2 seconds ago). `showLine` puts the line being spoken under the title. Browsers that lack an action simply skip it.

## Saving exports

`src/lib/save.ts` writes every export. Where the browser has `showSaveFilePicker` (the File System Access API in desktop Chrome and Edge), a save dialog opens with one remembered folder (`id: 'hushscribe-export'`) and the file is written there. Elsewhere, and if the dialog is refused, the file is downloaded with `downloadBlob`. Closing the dialog cancels the export.

The browser only opens the dialog during a click or key press. So the MP4 export asks where to save *before* it renders (`chooseDestination`), writes when rendering finishes (`writeTo`), and removes the empty file if the export is cancelled or fails (`discard`). Transcript and subtitle files are built synchronously, so they go through `saveBlob` in one step.

## Opening files from outside the app

Once Hushscribe is installed as an app, files can arrive without the drop zone. `src/lib/launch.ts` collects them, and `App.tsx` starts each one as a new transcript when the device check is done and no job is running.

- **Open with.** `file_handlers` in `public/manifest.webmanifest` lists the audio and video types. When the operating system opens a file with Hushscribe, Chrome hands it over through `window.launchQueue`. `launch_handler` is `focus-existing`, so an open window takes the file instead of a second window starting.
- **Share sheet.** `share_target` makes the system share sheet POST the file to `/app/share-target`. There's no server behind that address: the service worker answers it, puts the file in the `hushscribe-share` cache and redirects to `/app/?shared`. The app reads the file, deletes it from the cache and removes `?shared` from the address.

Both are Chromium features (desktop Chrome and Edge for Open with, Android for sharing). Other browsers ignore them. `e2e/launch.mjs` tests both.

## Where data lives

| What | Where |
| --- | --- |
| Projects (media file, transcript, speakers, caption style) | IndexedDB database `hushscribe`, store `projects` (`src/lib/db.ts`) |
| Preferences (model, language, custom words, theme, caption presets) | `localStorage`, keys starting with `hushscribe.` |
| Speech and speaker models | Transformers.js's Cache Storage, filled from Hugging Face on first use |
| The app's own files | The service worker's cache |
| A file shared from the share sheet, until the app opens it | Cache Storage, `hushscribe-share` |

Nothing is sent anywhere. The offline test (`e2e/offline.mjs`) checks this in CI: it transcribes once online, then stops the server, cuts the network, reloads and transcribes again, and fails if any request tries to leave the device.

## Models

| Model | Used for | Hugging Face repo |
| --- | --- | --- |
| Whisper base, small, large-v3 turbo | Speech recognition | `onnx-community/whisper-*_timestamped` |
| Moonshine base | Speech recognition in English (Instant) | `onnx-community/moonshine-base-ONNX` |
| Silero VAD | Skipping silence | `onnx-community/silero-vad` |
| pyannote segmentation 3.0 | Who speaks when | `onnx-community/pyannote-segmentation-3.0` |
| WeSpeaker ResNet34-LM | Voice prints | `onnx-community/wespeaker-voxceleb-resnet34-LM` |
| Opus-MT (one per language pair) | Translating transcripts when the browser has no translator | `Xenova/opus-mt-*` |
| MiniLM sentence embeddings | Finding chapters | `Xenova/all-MiniLM-L6-v2`, `Xenova/paraphrase-multilingual-MiniLM-L12-v2` |
| Qwen2.5 0.5B Instruct | Writing summaries when the browser has no summary model | `onnx-community/Qwen2.5-0.5B-Instruct` |

Licences and credits are in the [README](../README.md#credits).
