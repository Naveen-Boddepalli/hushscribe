<div align="center">

<img src="public/icons/icon-192.png" width="88" height="88" alt="Hushscribe logo" />

# Hushscribe

**Transcripts, subtitles and captioned videos that never leave your device.**

Drop in audio or video and get an editable transcript, subtitle files, or an MP4 with styled captions burned in.<br />
The speech model runs on your own GPU, inside the browser tab. Nothing is uploaded.

### [**Open Hushscribe →**](https://hushscribe.vercel.app/app/)

<sub>Free and open source, no sign-up. Works in Chrome, Edge, Safari and Firefox.</sub>

![No upload](https://img.shields.io/badge/uploads-none-2e9e6a?style=flat-square)
![No account](https://img.shields.io/badge/account-not%20needed-2e9e6a?style=flat-square)
![Works offline](https://img.shields.io/badge/offline-after%20first%20visit-3a5bd9?style=flat-square)
![No watermark](https://img.shields.io/badge/watermark-never-3a5bd9?style=flat-square)
[![MIT License](https://img.shields.io/badge/license-MIT-3a5bd9?style=flat-square)](LICENSE)
![Whisper](https://img.shields.io/badge/speech-Whisper%20%C2%B7%20WebGPU-555?style=flat-square)
[![CI](https://img.shields.io/github/actions/workflow/status/Naveen-Boddepalli/hushscribe/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Naveen-Boddepalli/hushscribe/actions/workflows/ci.yml)

[Features](#features) · [Demo](#demo) · [How it works](#how-it-works) · [Speed and accuracy](#speed-and-accuracy) · [Privacy](#privacy-verified) · [Browsers](#browser-support) · [Run it](#run-it-yourself) · [Contributing](#contributing)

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

- **Choose folder** to review audio and video files and transcribe them one at a time. Each recording becomes a separate local project. Subfolders are skipped. Clear the queue to finish just the current file. Keep the tab open while the queue runs.
- **OpenAI Whisper** in three sizes (Fast, Balanced, Best). The app picks one for your device and shows the download size first.
- **Instant**, for English: [Moonshine](https://huggingface.co/UsefulSensors/moonshine-base) base, a 63–154 MB download that's faster than the Fast model and quick on a computer with no WebGPU. It suits live transcription. It knows only English, so for another language or a translation the app uses Fast instead.
- **About 100 languages**, detected automatically, with **word-level timings**.
- **Custom words**: list names and jargon, and Whisper is prompted to spell them your way.
- **Translate** any supported language into English with Whisper, or **translate the finished transcript into up to 30 languages**, keeping every line's timing and speaker, so you get subtitles in another language. It runs on your device: Chrome's built-in translator where available, otherwise an [Opus-MT](https://github.com/Helsinki-NLP/Opus-MT) model.
- Silence is skipped with **Silero VAD**, and partial results are **saved as they stream in**, so a long file can stop and resume.
- **Install it as an app** (Chrome, Edge, Android) to use **Open with → Hushscribe** on recordings in Finder or Explorer, or **share** a voice note or video into it from your phone. The file still never leaves the device.

</td>
<td width="50%" valign="top">

### ✍️ Edit
- Fix text inline. **Split** with Enter, **join** with Backspace, and **undo or redo** anything.
- **Waveform timeline**: drag a line's edges to retime it (they snap to words) or drag the line to move it. Keyboard nudging works too.
- **Find and replace**, and a **karaoke highlight** of the word being spoken.
- **Browser tools (experimental)**. In a browser with [WebMCP](https://developer.chrome.com/docs/ai/webmcp/updates), open a project and choose **Enable browser tools**. Review each request to resume transcription, save SRT or VTT locally, or rename a speaker by number. The tools return status messages only. Choose **Disable browser tools** to disconnect. Switching projects, starting transcription or reloading also disconnects.
- **Media keys and the lock screen** control playback. Previous and next jump between lines, and the line being spoken shows under the title.
- **Transcribe live** from your microphone or a browser tab (a meeting, a video, a stream), with the text appearing a moment after each phrase. When you stop, the recording is kept with the transcript, ready to edit and export like any other. A tab keeps its picture too.
- **See which words to check.** Words Whisper wasn't sure of get a dotted underline. Press F8 to jump to the next one: it's selected and played, so you can listen and type the fix, or mark it right.
- **Edit the recording by editing the text.** Select words and press ⌘/Ctrl+Shift+X, or click the scissors on a line, to cut them out. The pause after them goes too. “Cut fillers” removes timed English hesitations such as “um” and “uh” in one undoable edit. Playback jumps over cuts, and "Shorten pauses" trims every silence over a second. The MP4 and subtitle exports leave the cut parts out, and you can export the edited video or audio on its own. Your transcript is never changed, so anything cut can be put back.
- **Summary, key points and chapters**, made on your device. The Summary panel flags possible English commitments and requests with clickable timestamps and a copyable checklist. Chapters land where the topic changes, ready to paste into a YouTube description. Chrome's built-in model writes the summary where available, otherwise a small model runs on your graphics card. With neither, you still get chapters named by their keywords.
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
| **MP4** | Captions burned into the picture, encoded with your device's hardware video encoder |
| **Edited MP4**, **M4A** | The video or audio with the cut parts left out, sound trimmed to the sample with a short fade at each join |
| **Word (DOCX)**, **Markdown**, **TXT** | Readable transcripts: one paragraph per speaker turn, with timestamps |
| **JSON** | Everything, including word timings |

Once something is cut, subtitles and documents follow the edited version, so they line up with the edited video. Untick "Leave out the cut parts" in the Export menu to time them to the original.

In Chrome and Edge on a computer, a save dialog lets you choose the folder and file name, and remembers the folder next time. Other browsers download the file as usual.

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

**Landing page.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/landing-dark.png" />
  <img src="docs/images/landing-light.png" alt="The Hushscribe landing page" />
</picture>

</details>

## How it works

1. **Your file is read in the browser.** Audio is pulled out of the file on your device; long recordings are read in pieces, so they don't fill your memory.
2. **Silence is skipped**, and the speech is sent to **Whisper**, running on your graphics card (WebGPU) or, if your browser doesn't have that, on the processor.
3. **Speakers are found** by comparing voice prints, also on your device.
4. **You edit, style and export.** The caption preview and the MP4 export are drawn by the same renderer, so the video looks exactly like the preview.

The speech models are downloaded from Hugging Face the first time you use them and kept by your browser. The app itself is stored too, so after your first visit Hushscribe opens and works with no internet connection. Your projects are saved in your browser, on your device.

## Speed and accuracy

Measured on a Mac with WebGPU in Chrome, on clean speech. Recordings with background noise, strong accents or people talking over each other will be less accurate; if that matters, pick a bigger model.

| Model | Download | Speed (4:39 clip) | Word error rate |
| --- | --- | --- | --- |
| **Fast**: Whisper base | ~206 MB | **11.4×** real time (24 s) | 1.4% |
| **Balanced**: Whisper small | ~299 MB | **5.6×** (50 s) | 0.3% |
| **Best**: Whisper large-v3 turbo | ~564 MB | **4.8×** (58 s) | 0.1% |

Instant isn't in that table yet. On the 5.7-second test clip it took 3.3 s, where Whisper base took 5–6 s, both including loading the model. Its word times came within 0.3 s of Whisper's.

| Other steps | Time |
| --- | --- |
| Finding speakers, 1:46 interview | ~4 s (voice prints on WebGPU) |
| MP4 export, 60 s of 1080×1920 video, Bold creator preset | ~12 s |
| Voice activity detection | ~15 s per hour of audio |

Speed depends on your graphics card. Without WebGPU, Hushscribe runs on the processor with smaller model files (Fast is ~77 MB there), which is slower.

## Privacy, verified

"Nothing leaves your device" is checked by an [automated test](e2e/offline.mjs), not just promised. On every change to the app, [CI](https://github.com/Naveen-Boddepalli/hushscribe/actions/workflows/ci.yml) runs it in Chrome, and [another workflow](https://github.com/Naveen-Boddepalli/hushscribe/actions/workflows/browsers.yml) runs it in Firefox and WebKit. The test:

1. **Online:** opens the app and transcribes a clip, which downloads the model.
2. **Offline:** **stops the web server, turns the network off**, reloads, and transcribes again.
3. **Checks** that the transcript still comes back and that not a single request reached the network.

Translating or summarizing a transcript keeps the text on the device too. Opus-MT models come from Hugging Face like the speech models. So do the topic and summary models. In Chrome and Edge, the browser downloads its own language packs and summary model from its maker the first time. Only the model is fetched; your transcript isn't sent anywhere.

A deliberate leak makes the test fail, so the check has teeth. There are no analytics, no cookies and no accounts. The only thing the host sees is ordinary server logs of page loads, as the [privacy page](https://hushscribe.vercel.app/privacy/) explains.

## Browser support

| Browser | Status |
| --- | --- |
| **Chrome, Edge** (desktop) | ✅ Recommended. Uses WebGPU, the fastest path |
| **Safari, Firefox** | ✅ Works offline. Uses WebGPU where the browser has it, otherwise the processor |
| **Phones** | Pick the Fast model: the bigger ones need more memory than most phones have |

If your browser can't encode MP4 video, the app tells you and offers the ASS subtitle export instead.

## Run it yourself

The easiest way to use Hushscribe is at **[hushscribe.vercel.app](https://hushscribe.vercel.app/app/)**. It's a static web app, so you can also run your own copy. You need [Node 24](https://nodejs.org/):

```bash
git clone https://github.com/Naveen-Boddepalli/hushscribe.git
cd hushscribe
npm install
npm run dev
```

Then open <http://localhost:5173/app/>.

To host your own copy, run `npm run build` and serve the `dist/` folder from any static host. Send these two headers with every file, so the processor path can use several threads:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

[`vercel.json`](vercel.json) has the full set of headers and cache rules used for the live site.

For local automation, the optional [MCP server](mcp/README.md) transcribes English, labels speakers, formats SRT and renders captions with optional FFmpeg. Your MCP client receives the results.

## Contributing

Bug reports, fixes and ideas are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md): it covers setup, tests, code style and what runs on a pull request. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the app is put together.

- **Found a bug?** [Open a bug report](https://github.com/Naveen-Boddepalli/hushscribe/issues/new?template=bug_report.yml).
- **Not a Mac?** [Share how fast it runs on your device](https://github.com/Naveen-Boddepalli/hushscribe/issues/new?template=device_report.yml). Speed has only been measured on a Mac so far.
- **Security problem?** Please [report it privately](SECURITY.md), not in a public issue.

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Credits

Models run in your browser and are downloaded from Hugging Face on first use:

- [Whisper](https://github.com/openai/whisper) (MIT), ONNX exports by onnx-community
- [Moonshine](https://huggingface.co/UsefulSensors/moonshine-base) by Useful Sensors (MIT), ONNX export by onnx-community, for the Instant model
- [Silero VAD](https://github.com/snakers4/silero-vad) (MIT)
- [pyannote segmentation 3.0](https://huggingface.co/pyannote/segmentation-3.0) (MIT), ONNX export by onnx-community
- [WeSpeaker ResNet34-LM](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); ONNX export by onnx-community
- [Opus-MT](https://github.com/Helsinki-NLP/Opus-MT) translation models by Helsinki-NLP (Apache 2.0), ONNX exports by Xenova, used when the browser has no built-in translator for a language pair
- [all-MiniLM-L6-v2 and paraphrase-multilingual-MiniLM-L12-v2](https://www.sbert.net/) sentence embeddings (Apache 2.0), ONNX exports by Xenova, for finding chapters
- [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) (Apache 2.0), ONNX export by onnx-community, for writing summaries when the browser has no summary model

Built with [Transformers.js](https://github.com/huggingface/transformers.js) and [ONNX Runtime Web](https://onnxruntime.ai/), [Mediabunny](https://mediabunny.dev/) (MPL 2.0) for reading and writing video, React and Vite. Caption fonts are Inter, Montserrat, Poppins, Anton, Bebas Neue, Bangers and Lora (SIL OFL 1.1, via Fontsource).

## License

Hushscribe is released under the [MIT License](LICENSE).

Third-party parts keep their own licences: Mediabunny is MPL 2.0, the WeSpeaker model is CC BY 4.0 (credit it if you redistribute it), and the caption fonts are SIL OFL 1.1. See [Credits](#credits).
