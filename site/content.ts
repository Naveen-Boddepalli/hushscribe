/*
 * Content of the static site: the landing page, search landing pages and one
 * page per language. Every claim here should match what the app really does
 * and the numbers measured in the README; update both together.
 */

import { icon } from './icons.ts'

export interface Faq {
  q: string
  a: string
}

export interface Page {
  /** URL path with a trailing slash, e.g. '/mp4-to-srt/'. */
  path: string
  title: string
  description: string
  h1: string
  /** One or two sentences under the heading. */
  lede: string
  /** Main content, trusted HTML written here. */
  body: string
  faqs?: Faq[]
  /** Call-to-action label. */
  cta?: string
}

export const APP_PATH = '/app/'

/** The questions most people ask, shared by several pages. */
export const FAQ: Record<string, Faq> = {
  upload: {
    q: 'Is my audio uploaded anywhere?',
    a: 'No. Your file is read and transcribed inside your browser tab. The only downloads are the app itself and the speech models (from Hugging Face, once, then cached). You can check: after the first run, turn off Wi-Fi and transcribe another file.',
  },
  free: {
    q: 'Is it really free? What is the catch?',
    a: 'Your own computer does the work, so each extra user costs almost nothing: the site is a set of static files. There is no account, no minute limit and no watermark.',
  },
  speed: {
    q: 'How fast is it?',
    a: 'It depends on your device. On a recent Mac with WebGPU, the Fast model transcribes about 11 times faster than real time and the Best model about 5 times (a 5-minute file in about a minute). Without WebGPU it runs on the CPU and is several times slower, but it still finishes.',
  },
  browsers: {
    q: 'Which browsers work?',
    a: 'Chrome and Edge on desktop are fastest, because they support WebGPU. Other browsers use a slower CPU path. Burning captions into video needs WebCodecs video encoding; the app checks for it and tells you if your browser can’t do it. SRT, VTT and ASS exports work everywhere.',
  },
  storage: {
    q: 'Where are my files kept?',
    a: 'In your browser’s own storage on this device (IndexedDB), so your projects are still there next time. Delete a project from the sidebar and it is gone. Nothing is synced anywhere.',
  },
  accuracy: {
    q: 'How accurate is it?',
    a: 'It uses OpenAI’s Whisper models, which are very good on clear speech in widely spoken languages. Noisy rooms, crosstalk, strong accents and less common languages need more corrections, which is why the app has a full editor.',
  },
  languages: {
    q: 'Which languages are supported?',
    a: 'Whisper understands about 100 languages and the app can detect the language for you. Quality is best for widely spoken languages such as English, Spanish, French and German. Any language can also be translated into English.',
  },
  offline: {
    q: 'Does it work offline?',
    a: 'Yes, after the first visit. The app installs itself for offline use, and each model is cached the first time you use it.',
  },
  speakers: {
    q: 'Can it tell who is speaking?',
    a: 'Yes. “Find speakers” labels each line with a speaker, on your device. You can rename speakers, merge two that are the same person, and fix single lines. It works best with a few clear voices; crosstalk and very short replies are harder.',
  },
  watermark: {
    q: 'Is there a watermark on exported videos?',
    a: 'No, never.',
  },
}

const yes = icon('check', 16)
const no = icon('minus', 16)

const steps = (items: string[]) => `<ol class="steps">${items.map((s) => `<li>${s}</li>`).join('')}</ol>`

const privacyNote = `<section class="note"><span class="note-icon">${icon('shield', 26)}</span><h2>Private by design</h2><p>Hushscribe runs the speech model in your browser. Your recording never leaves your device: no upload, no account, no tracking scripts. After the first visit it works with Wi-Fi turned off.</p></section>`

export const LANDING: Page = {
  path: '/',
  title: 'Hushscribe: free, private transcription and subtitles in your browser',
  description:
    'Transcribe audio and video, edit subtitles and burn captions into video, all in your browser. No upload, no signup, no minute limits, no watermark. Works offline.',
  h1: 'Transcripts and subtitles that never leave your device',
  lede: 'Drop in audio or video and get an editable transcript, subtitles and captioned video. Everything runs in your browser. No upload, no signup, no minute limits, no watermark.',
  cta: 'Start transcribing',
  body: `
<section>
<span class="kicker">Everything in one place</span>
<h2>From raw recording to finished subtitles</h2>
<div class="features">
  <div><span class="f-icon">${icon('audio', 20)}</span><h3>Transcribe</h3><p>Whisper speech recognition on your own GPU or CPU. About 100 languages, detected for you, with word-level timings. Add names and jargon so they’re spelled your way.</p></div>
  <div><span class="f-icon">${icon('edit', 20)}</span><h3>Edit</h3><p>Fix text inline, split and join lines, drag timings on a waveform, find and replace, undo anything. The word being spoken is highlighted as it plays.</p></div>
  <div><span class="f-icon">${icon('captions', 20)}</span><h3>Subtitles</h3><p>Export SRT, VTT and styled ASS, or the transcript as Word, Markdown, text or JSON. Line length, reading speed and time on screen are checked, and fixed in one click.</p></div>
  <div><span class="f-icon">${icon('video', 20)}</span><h3>Captions on video</h3><p>Burn styled, animated captions into an MP4 for Reels, Shorts and TikTok. Presets, word highlight, crop to 9:16. No watermark.</p></div>
  <div><span class="f-icon">${icon('users', 20)}</span><h3>Speakers</h3><p>Label who said what, rename speakers and fix mistakes. Transcripts come out as readable interviews, and captions can show each speaker’s name and colour.</p></div>
  <div><span class="f-icon">${icon('languages', 20)}</span><h3>Translate</h3><p>Turn speech in any supported language into English subtitles.</p></div>
</div>
</section>
<section id="how">
  <span class="kicker">How it works</span>
  <h2>Four steps, no account</h2>
  ${steps([
    'Open the app and drop in an audio or video file (MP3, M4A, WAV, MP4, MOV, WebM).',
    'The first time, your browser downloads a speech model (from about 80 MB to 1 GB, depending on the model and your device) and keeps it for next time.',
    'Text streams in as it is transcribed. Edit it, label speakers, style captions.',
    'Export subtitles, a transcript, or an MP4 with the captions burned in.',
  ])}
</section>
<section>
  <span class="kicker">Compared</span>
  <h2>Why not a cloud service?</h2>
  <div class="compare-wrap"><table class="compare">
    <thead><tr><th></th><th>Typical cloud service</th><th>Hushscribe</th></tr></thead>
    <tbody>
      <tr><td>Your audio</td><td>${no}Uploaded to their servers</td><td>${yes}Stays on your device</td></tr>
      <tr><td>Account</td><td>${no}Required</td><td>${yes}None</td></tr>
      <tr><td>Limits</td><td>${no}Minutes per month or per file</td><td>${yes}None</td></tr>
      <tr><td>Price</td><td>${no}Monthly subscription</td><td>${yes}Free</td></tr>
      <tr><td>Captioned video</td><td>${no}Often watermarked on free plans</td><td>${yes}No watermark</td></tr>
      <tr><td>Offline</td><td>${no}No</td><td>${yes}Yes, after the first visit</td></tr>
    </tbody>
  </table></div>
</section>
${privacyNote}
<section>
  <span class="kicker">Who it’s for</span>
  <h2>Made for people with real recordings</h2>
  <ul class="for">
    <li><strong>Creators:</strong> subtitles for YouTube, captions burned into Reels and Shorts.</li>
    <li><strong>Students:</strong> lecture recordings into searchable notes.</li>
    <li><strong>Journalists and researchers:</strong> interviews you can’t upload, with speaker labels.</li>
    <li><strong>Podcasters:</strong> transcripts and show notes, episode after episode, with no minute cap.</li>
  </ul>
</section>`,
  faqs: [FAQ.upload, FAQ.free, FAQ.speed, FAQ.browsers, FAQ.storage, FAQ.accuracy, FAQ.languages, FAQ.speakers],
}

export const SEO_PAGES: Page[] = [
  {
    path: '/free-transcription-no-upload/',
    title: 'Free transcription with no upload | Hushscribe',
    description: 'Transcribe audio and video for free without uploading it anywhere. The speech model runs in your browser, so your recording stays on your device.',
    h1: 'Free transcription, no upload',
    lede: 'Most transcription sites send your recording to their servers. Hushscribe runs the speech model in your browser instead, so the file never leaves your device.',
    cta: 'Transcribe a file',
    body: `
<section><h2>How to transcribe without uploading</h2>${steps([
      'Open Hushscribe. There is nothing to sign up for.',
      'Drop in your audio or video file. It is read locally by your browser.',
      'Watch the transcript appear, then fix anything the model misheard.',
      'Export a Word document, text, Markdown, SRT or VTT.',
    ])}</section>
${privacyNote}
<section><h2>Good for recordings you can’t share</h2><p>Interviews with sources, medical or legal conversations, research participants, private voice notes: anything you shouldn’t hand to a third-party server. There are also no minute limits, so long recordings are fine.</p></section>`,
    faqs: [FAQ.upload, FAQ.free, FAQ.offline, FAQ.storage, FAQ.accuracy],
  },
  {
    path: '/mp4-to-srt/',
    title: 'MP4 to SRT: free subtitle generator, no upload | Hushscribe',
    description: 'Turn an MP4 video into an SRT subtitle file for free. Automatic transcription in your browser, a subtitle editor, and no upload.',
    h1: 'MP4 to SRT, free and private',
    lede: 'Make an SRT subtitle file from any MP4, MOV or WebM video. The speech is transcribed in your browser and you can fix every line before you export.',
    cta: 'Make subtitles',
    body: `
<section><h2>How to convert MP4 to SRT</h2>${steps([
      'Open Hushscribe and drop in your video.',
      'Wait for the transcript. Lines are already sized for subtitles.',
      'Fix any words, adjust timings by dragging on the waveform, and let “Fix lines” sort out lines that are too long or too fast to read.',
      'Click SRT to download. VTT, TXT and styled ASS are there too.',
    ])}</section>
<section><h2>Subtitles that follow the rules</h2><p>Set characters per line, lines per subtitle, shortest and longest time on screen, and reading speed. Lines that break the rules are flagged, and two-line subtitles are balanced so they read well.</p></section>
${privacyNote}`,
    faqs: [FAQ.upload, FAQ.accuracy, FAQ.languages, FAQ.browsers],
  },
  {
    path: '/transcribe-audio-offline/',
    title: 'Transcribe audio offline in your browser | Hushscribe',
    description: 'Transcribe audio offline with no software to install. Hushscribe runs Whisper in your browser and keeps working with Wi-Fi turned off.',
    h1: 'Transcribe audio offline',
    lede: 'No installer, no account. Open Hushscribe once and it keeps working with Wi-Fi off: the app and the speech models are cached in your browser.',
    cta: 'Open Hushscribe',
    body: `
<section><h2>How offline mode works</h2>${steps([
      'Open Hushscribe while you’re online and transcribe one file. This downloads the app and the speech model you picked.',
      'From then on, open the same address in the same browser, even with no connection.',
      'Your projects are saved on the device and are there next time.',
    ])}<p>On a desktop you can also install it as an app from the browser’s address bar.</p></section>
${privacyNote}`,
    faqs: [FAQ.offline, FAQ.upload, FAQ.speed, FAQ.storage],
  },
  {
    path: '/add-captions-to-video-free/',
    title: 'Add captions to video free, no watermark | Hushscribe',
    description: 'Add styled, animated captions to your video for free. No watermark, no signup, no upload. Export an MP4 with the captions burned in.',
    h1: 'Add captions to a video, free and with no watermark',
    lede: 'Transcribe your video, pick a caption style, and export an MP4 with the captions burned into the picture. It all happens in your browser.',
    cta: 'Caption a video',
    body: `
<section><h2>How to add captions</h2>${steps([
      'Drop your video into Hushscribe and let it transcribe.',
      'Fix any words in the editor.',
      'Pick a preset or make your own style: font, size, colours, outline, background box, position.',
      'Click “MP4 with captions”. What you see in the preview is what you get.',
    ])}</section>
<section><h2>Styles that look like the big apps</h2><p>Eight presets, seven open-licence fonts, the spoken word highlighted as it’s said, one to five words at a time or full lines, and captions you can drag anywhere on the video. Save your own presets too.</p></section>
${privacyNote}`,
    faqs: [FAQ.watermark, FAQ.upload, FAQ.browsers, FAQ.free],
  },
  {
    path: '/auto-captions-for-reels/',
    title: 'Auto captions for Reels, Shorts and TikTok | Hushscribe',
    description: 'Automatic animated captions for Instagram Reels, YouTube Shorts and TikTok. Crop to 9:16, highlight each word, export MP4 with no watermark.',
    h1: 'Auto captions for Reels, Shorts and TikTok',
    lede: 'Big, bold, word-by-word captions for vertical video, made in your browser. Free, no watermark, and your clip is never uploaded.',
    cta: 'Caption a Reel',
    body: `
<section><h2>Short-form captions in four steps</h2>${steps([
      'Drop in your clip. Hushscribe transcribes it with word timings.',
      'Pick “Bold creator”, “Punch” or another preset: two or three words at a time, with the spoken word popping out.',
      'Choose 9:16 and crop, or fit a landscape clip over a blurred background.',
      'Export the MP4 and post it.',
    ])}<p>On our test Mac, a 60-second 1080×1920 clip exports in about 12 seconds.</p></section>
${privacyNote}`,
    faqs: [FAQ.watermark, FAQ.speed, FAQ.browsers, FAQ.upload],
  },
]

interface Lang {
  code: string
  name: string
  slug: string
  /** How well Whisper handles it, in plain words. */
  quality: 'very good' | 'good' | 'usable'
  note?: string
}

/** Languages offered in the app's picker; quality follows Whisper's published results. */
export const LANGS: Lang[] = [
  { code: 'en', name: 'English', slug: 'english', quality: 'very good' },
  { code: 'es', name: 'Spanish', slug: 'spanish', quality: 'very good' },
  { code: 'fr', name: 'French', slug: 'french', quality: 'very good' },
  { code: 'de', name: 'German', slug: 'german', quality: 'very good' },
  { code: 'it', name: 'Italian', slug: 'italian', quality: 'very good' },
  { code: 'pt', name: 'Portuguese', slug: 'portuguese', quality: 'very good' },
  { code: 'nl', name: 'Dutch', slug: 'dutch', quality: 'very good' },
  { code: 'ru', name: 'Russian', slug: 'russian', quality: 'very good' },
  { code: 'uk', name: 'Ukrainian', slug: 'ukrainian', quality: 'good' },
  { code: 'pl', name: 'Polish', slug: 'polish', quality: 'very good' },
  { code: 'tr', name: 'Turkish', slug: 'turkish', quality: 'good' },
  { code: 'ja', name: 'Japanese', slug: 'japanese', quality: 'very good' },
  { code: 'ko', name: 'Korean', slug: 'korean', quality: 'very good' },
  { code: 'zh', name: 'Chinese', slug: 'chinese', quality: 'good', note: 'Whisper may write Simplified or Traditional characters; check before you publish.' },
  { code: 'id', name: 'Indonesian', slug: 'indonesian', quality: 'good' },
  { code: 'vi', name: 'Vietnamese', slug: 'vietnamese', quality: 'good' },
  { code: 'ar', name: 'Arabic', slug: 'arabic', quality: 'good' },
  { code: 'hi', name: 'Hindi', slug: 'hindi', quality: 'usable', note: 'With the Fast model, Hindi can come out in Urdu script. Use the Best model for Hindi.' },
  { code: 'ur', name: 'Urdu', slug: 'urdu', quality: 'usable' },
  { code: 'bn', name: 'Bengali', slug: 'bengali', quality: 'usable' },
  { code: 'mr', name: 'Marathi', slug: 'marathi', quality: 'usable' },
  { code: 'ta', name: 'Tamil', slug: 'tamil', quality: 'usable' },
  { code: 'te', name: 'Telugu', slug: 'telugu', quality: 'usable' },
]

const QUALITY: Record<Lang['quality'], string> = {
  'very good': 'Whisper is very good at {name}: clear recordings usually need only light corrections.',
  good: 'Whisper does well with {name}, though you should expect to correct a few words per minute, more on noisy recordings.',
  usable:
    'Whisper understands {name}, but accuracy is lower than for the most widely spoken languages. Use the Best model and plan to review the transcript.',
}

export function languagePage(l: Lang): Page {
  const english = l.code === 'en'
  return {
    path: `/transcribe/${l.slug}/`,
    title: `Transcribe ${l.name} audio to text, free and private | Hushscribe`,
    description: `Free ${l.name} transcription and subtitles in your browser. No upload, no signup, no minute limits.${english ? '' : ` Translate ${l.name} speech into English too.`}`,
    h1: `${l.name} transcription, free and private`,
    lede: `Turn ${l.name} audio and video into text and subtitles, right in your browser. Nothing is uploaded.`,
    cta: `Transcribe ${l.name}`,
    body: `
<section><h2>How well does it work for ${l.name}?</h2><p>${QUALITY[l.quality].replace('{name}', l.name)}</p>${l.note ? `<p><strong>Tip:</strong> ${l.note}</p>` : ''}</section>
<section><h2>How to transcribe ${l.name}</h2>${steps([
      `Open Hushscribe and choose ${l.name} under Language, or leave it on “Detect automatically”.`,
      'Pick a model. Best is the most accurate; Fast is quickest and the smallest download.',
      'Drop in your file and edit the transcript as it appears.',
      english ? 'Export subtitles or a transcript.' : `Export ${l.name} subtitles, or click “Make an English version” to translate the speech into English.`,
    ])}</section>
${privacyNote}`,
    faqs: [FAQ.upload, FAQ.accuracy, FAQ.free],
  }
}

/** Each language's name in its own script, shown under the English name. */
const NATIVE: Record<string, string> = {
  en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', nl: 'Nederlands',
  ru: 'Русский', uk: 'Українська', pl: 'Polski', tr: 'Türkçe', ja: '日本語', ko: '한국어', zh: '中文',
  id: 'Bahasa Indonesia', vi: 'Tiếng Việt', ar: 'العربية', hi: 'हिन्दी', ur: 'اردو', bn: 'বাংলা', mr: 'मराठी',
  ta: 'தமிழ்', te: 'తెలుగు',
}

const QUALITY_LABEL: Record<Lang['quality'], string> = { 'very good': 'Very good accuracy', good: 'Good accuracy', usable: 'Usable accuracy' }

export const LANGUAGE_INDEX: Page = {
  path: '/transcribe/',
  title: 'Transcription by language | Hushscribe',
  description: 'Free, private transcription in English, Spanish, French, Hindi, Japanese and more, in your browser.',
  h1: 'Transcribe in your language',
  lede: 'Hushscribe uses Whisper, which understands about 100 languages. These are the ones you can pick in the app; it can also detect the language for you.',
  cta: 'Open Hushscribe',
  body: `<section class="lang-section"><ul class="langs">${LANGS.map(
    (l) =>
      `<li><a href="/transcribe/${l.slug}/"><b>${l.name}<i class="q q-${l.quality.replace(' ', '-')}" title="${QUALITY_LABEL[l.quality]}"></i></b><span lang="${l.code}" dir="auto">${NATIVE[l.code] ?? l.name}</span></a></li>`,
  ).join(
    '',
  )}<li><a class="lang-auto" href="${APP_PATH}"><b>${icon('sparkles', 15)} Auto-detect</b><span>Any of Whisper’s ~100 languages</span></a></li></ul><p class="lang-legend"><span><i class="q q-very-good"></i>Very good</span><span><i class="q q-good"></i>Good</span><span><i class="q q-usable"></i>Usable, use the Best model</span></p></section>`,
}

export const NOT_FOUND: Page = {
  path: '/404.html',
  title: 'Page not found | Hushscribe',
  description: 'There’s no page at this address.',
  h1: 'This page is silent',
  lede: 'We listened, but there’s nothing at this address. The page may have moved, or the link has a typo.',
  cta: 'Open Hushscribe',
  body: `
<section>
<span class="kicker">Where to next</span>
<h2>Try one of these</h2>
<div class="nf-links">
  <a href="${APP_PATH}"><span class="f-icon">${icon('audio', 18)}</span><span><b>Open the app</b><span>Transcribe audio or video in your browser.</span></span></a>
  <a href="/mp4-to-srt/"><span class="f-icon">${icon('captions', 18)}</span><span><b>MP4 to SRT</b><span>Turn a video into subtitle files.</span></span></a>
  <a href="/auto-captions-for-reels/"><span class="f-icon">${icon('video', 18)}</span><span><b>Captions for Reels and Shorts</b><span>Burn styled captions into vertical video.</span></span></a>
  <a href="/transcribe-audio-offline/"><span class="f-icon">${icon('offline', 18)}</span><span><b>Transcribe audio offline</b><span>Works with the Wi-Fi off after your first visit.</span></span></a>
  <a href="/transcribe/"><span class="f-icon">${icon('languages', 18)}</span><span><b>Languages</b><span>About 100 languages, detected for you.</span></span></a>
  <a href="/privacy/"><span class="f-icon">${icon('shield', 18)}</span><span><b>Privacy</b><span>How your files stay on your device.</span></span></a>
</div>
<p class="nf-report">Followed a link on this site that should work? <a href="https://github.com/Naveen-Boddepalli/hushscribe/issues/new?title=Broken%20link">Let us know on GitHub</a>.</p>
</section>`,
}

export const PRIVACY: Page = {
  path: '/privacy/',
  title: 'Privacy | Hushscribe',
  description: 'Hushscribe processes your audio and video on your own device. Here is exactly what is and isn’t sent over the network.',
  h1: 'Privacy',
  lede: 'Short version: your recordings and transcripts stay on your device.',
  cta: 'Open Hushscribe',
  body: `
<section><h2>What stays on your device</h2><ul><li>The audio and video files you open.</li><li>Transcripts, edits, speaker names, caption styles and saved presets.</li><li>Exported files, which your browser saves straight to your computer.</li></ul><p>They are kept in your browser’s storage for this site until you delete the project or clear the site’s data.</p></section>
<section><h2>What is downloaded</h2><ul><li>The app itself, from this website.</li><li>Speech, voice-activity and speaker models, from Hugging Face, the first time each is used. Hugging Face sees that a model was downloaded, as with any file download; it never sees your recordings.</li></ul></section>
<section><h2>What we collect</h2><p>Nothing. There are no accounts, no analytics, no advertising and no tracking scripts. Like any website, the hosting provider keeps standard server logs (such as IP address and pages requested) for security and operations.</p></section>
<section><h2>Check it yourself</h2><p>Transcribe one file so the model is cached, then turn off your network connection and transcribe another. It still works, because nothing needs to leave your device.</p></section>`,
}
