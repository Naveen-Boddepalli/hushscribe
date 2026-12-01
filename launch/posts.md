# Launch posts (drafts)

Replace `[SITE]` with the live address. Lines marked *(if open source)* only go in once the repo is public and has a licence. Keep the numbers in line with the facts list in [README.md](README.md).

---

## Show HN

**Title:** Show HN: Hushscribe – transcripts and subtitles that run entirely in your browser

**URL:** [SITE]

**First comment:**

> I wanted a transcription and subtitle tool I could use on interviews I'm not allowed to upload. So I built one where the speech model runs in the browser tab.
>
> How it works:
> - OpenAI Whisper runs through Transformers.js and ONNX Runtime, on WebGPU when it's there and WASM otherwise.
> - The model downloads once (80 MB to 1 GB depending on which you pick) and the browser keeps it.
> - Silero VAD skips silence and splits the audio into chunks, so long files don't blow up memory.
> - Word-level timestamps drive the editor and the karaoke-style captions.
> - Partial transcripts are saved to IndexedDB as they arrive.
>
> What you can do with it:
> - Edit the text and drag timings on a waveform.
> - Export SRT, VTT, styled ASS, Word, Markdown, TXT or JSON.
> - Add a list of names and jargon, and it's passed to Whisper as a prompt so they come out spelled right.
> - Burn captions into an MP4 (vertical crops for Reels and Shorts). It uses WebCodecs via Mediabunny, so nothing gets re-uploaded to encode.
> - Label speakers with pyannote segmentation plus WeSpeaker voice prints, clustered in the browser.
> - Translate into English.
>
> After the first visit a service worker holds the app, so it works with the network off. There's an automated test for this: it stops the server, cuts the network, reloads and transcribes again, and fails if any request goes past the service worker.
>
> On my Mac (WebGPU), Whisper base does 4:39 of audio in 24 s and large-v3 turbo in 58 s. I haven't measured integrated GPUs or phones yet. I'd love to hear numbers from yours (the app prints a speed line when it finishes).
>
> No account, no limits, no watermark, no analytics. Hosting is a static site, so it costs me close to nothing to keep it free.
>
> *(if open source)* Source: [GitHub link] ([licence])

---

## r/SideProject

**Title:** I built a free transcription + caption tool that never uploads your files (runs in the browser, works offline)

> Hushscribe turns audio or video into an editable transcript, subtitle files, or an MP4 with styled captions burned in. The speech model (Whisper) runs on your own GPU inside the browser tab, so the file never leaves your computer.
>
> - No signup, no minute limits, no watermark
> - SRT / VTT / ASS / Word / Markdown / JSON export, plus captioned MP4 with 8 presets and word-by-word highlighting
> - Vertical crops for Reels, Shorts and TikTok
> - Speaker labels and translation to English
> - Works offline after the first visit
>
> It's a static site, so running it costs me almost nothing and it can stay free. Feedback welcome, especially speed on Windows laptops and phones: [SITE]

---

## r/podcasting

*Check the sub's rules first; if self-promotion is limited to a weekly thread, post there.*

**Title:** Free tool for transcripts and show notes that doesn't upload your episodes

> I made a transcription tool that runs entirely in your browser: [SITE]
>
> For podcasts specifically:
> - It labels speakers (host, guest, caller) and you can rename or merge them.
> - Word, Markdown and TXT exports give one paragraph per speaker turn with timestamps, which is a decent start for show notes.
> - Add guest names and show-specific words so they're spelled right.
> - SRT/VTT for YouTube uploads, or burn captions into clips for social.
> - No minute caps. Long episodes are processed in chunks and saved as they go, so you can stop and resume.
>
> Your audio stays on your machine (it works with Wi-Fi off once loaded). The first run downloads a speech model, after that it's instant to start. Speaker labels work well on clean audio; I'd love to hear how it does on real multi-mic recordings with crosstalk.

---

## r/youtubers

*Check the sub's rules first.*

**Title:** Free auto-captions for Shorts/Reels with no watermark, done in your browser

> I built a caption tool because the free ones either watermark the video or make you upload it: [SITE]
>
> - Drop in a video, get word-timed captions, fix any words.
> - Pick a style: 8 presets, word-by-word highlight, your colours and fonts. Drag the captions where you want them.
> - Crop to 9:16, 1:1 or 4:5 (or pad with a blurred background).
> - Export an MP4 with captions burned in. A 60-second 1080p vertical clip takes about 12 seconds on my Mac.
> - Or export SRT/VTT to upload as YouTube subtitles.
>
> Free, no account, no watermark, and the video never leaves your computer.

---

## r/selfhosted (only once the code is public)

**Title:** Hushscribe: private transcription/subtitles as a static site you can host yourself

> A static web app that runs Whisper in the browser. There's no backend: the server only serves files, and your audio never leaves the user's device. Host it on anything that can serve static files with two headers (COOP/COEP, for multithreaded WASM).
>
> - Transcripts, subtitles (SRT/VTT/ASS), burned-in captions, speaker labels, translation to English
> - Works offline after the first load (service worker), with a test that checks zero network requests
> - Models load from Hugging Face by default, and you could mirror them
>
> Source: [GitHub link] ([licence]) · Hosted version: [SITE]

---

## Product Hunt

**Name:** Hushscribe
**Tagline (60 chars max):** Private transcripts and captions that run in your browser
**Topics:** Productivity, Video, Privacy, Artificial Intelligence

**Description:**
> Drop in audio or video and get an editable transcript, subtitles, or an MP4 with styled captions burned in. The speech model runs on your own device, inside the browser, so nothing is uploaded. Free, no signup, no minute limits, no watermark, and it works offline after the first visit.

**Maker comment:**
> Hi Product Hunt! I built Hushscribe for audio I'm not allowed to upload: interviews, lectures, client calls. Whisper runs in the browser on your GPU. You get a proper editor (waveform, word timings, find and replace) and exports for subtitles and captioned Reels/Shorts. Speaker labels and English translation are built in.
>
> It's a static site, so it can stay free. I'd love feedback on speed on your device and which caption styles you want next.

**Gallery:** hook video first, then: the transcript editor with speakers; the caption styler on a 9:16 video; the export menu; the landing page hero.

---

## Indie Hackers

**Title:** Launching a free, private transcription tool with near-zero running costs

> I just launched Hushscribe ([SITE]): transcripts, subtitles and captioned videos made in the browser.
>
> The bet: transcription has become a commodity, and the paid tools charge monthly mostly for compute and storage. If the model runs on the user's GPU, each extra user costs me roughly nothing. It's a static site on a free hosting tier, and the models come from Hugging Face's CDN. So the product can be free with no caps, and privacy comes built in rather than as a policy.
>
> What I learned building it:
> - Whisper in the browser is fast on WebGPU (11× real time for the small model on my Mac) but the first model download is the main drop-off risk, so the default is the smallest model.
> - The editor is where people spend their time, not the transcription.
> - Burning captions into video is now doable in the browser with WebCodecs, no ffmpeg needed.
>
> Plan for keeping it going: donations, and maybe a paid desktop build later. Never a cap on the web app. Happy to answer questions about the stack or the economics.

---

## Peerlist

**Title:** Hushscribe: private transcription and captions in the browser

> Shipped Hushscribe: drop in audio or video, get an editable transcript, subtitle files or a captioned MP4. Whisper runs on your device through WebGPU, so nothing is uploaded, and it works offline after the first visit.
>
> Stack: React, Transformers.js, ONNX Runtime Web, Mediabunny (WebCodecs) for video, pyannote + WeSpeaker for speaker labels, a service worker for offline, and a static site on Netlify.
>
> Free, no signup, no watermark: [SITE]
