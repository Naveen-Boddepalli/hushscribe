import { APP_PATH, LANGS, type Page } from './content.ts'
import { icon, logo } from './icons.ts'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Waveform bars for the landing mockup; deterministic so every build is identical. */
const waveBars = () => {
  const n = 180
  let bars = ''
  for (let i = 0; i < n; i++) {
    const h = 0.18 + 0.82 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11) + 0.25 * Math.sin(i * 1.7))
    const height = Math.min(1, h) * 40
    bars += `<rect x="${i * 5}" y="${(40 - height) / 2}" width="2.4" height="${height.toFixed(1)}" rx="1.2"/>`
  }
  return `<svg viewBox="0 0 ${n * 5} 40" preserveAspectRatio="none" fill="currentColor">${bars}</svg>`
}

/** A picture of the app in plain HTML and CSS: caption preview, transcript, waveform. */
const MOCKUP = `<div class="mock" aria-hidden="true">
<div class="mock-bar"><i></i><i></i><i></i><b>interview.mp4 · Hushscribe</b></div>
<div class="mock-body">
<div class="mock-video"><div class="mock-cap">Your audio<em>never</em>leaves</div></div>
<div class="mock-lines">
<div class="mock-line"><span>0:00</span><span><b class="mock-spk" style="color:#3a7bd5">Samantha</b>Welcome back to the show.</span></div>
<div class="mock-line"><span>0:04</span><span><b class="mock-spk" style="color:#e0703a">Daniel</b>So where does the transcription actually happen?</span></div>
<div class="mock-line on"><span>0:09</span><span><b class="mock-spk" style="color:#3a7bd5">Samantha</b>Right here, on <mark>your</mark> own laptop. Nothing is uploaded.</span></div>
<div class="mock-line"><span>0:15</span><span>That’s why it still works with the Wi-Fi off.</span></div>
</div>
</div>
<div class="mock-wave">${waveBars()}</div>
</div>`

const TRUST = `<div class="trust"><span>${icon('lock', 16)} Never leaves your device</span><span>${icon('offline', 16)} Works offline</span><span>${icon('infinity', 16)} No limits, no watermark</span></div>`

/** A flat, "silent" waveform for the 404 page; deterministic so every build is identical. */
const flatBars = () => {
  const n = 110
  let bars = ''
  for (let i = 0; i < n; i++) {
    const height = 1.4 + 1.4 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.23))
    bars += `<rect x="${i * 4}" y="${(12 - height / 2).toFixed(2)}" width="2" height="${height.toFixed(2)}" rx="1"/>`
  }
  return `<svg viewBox="0 0 ${n * 4} 24" preserveAspectRatio="none" fill="currentColor">${bars}</svg>`
}

/** 404 artwork: the digits drawn as audio bars, then a flat line where the speech should be. */
const NOT_FOUND_ART = `<div class="nf-art" aria-hidden="true"><span class="nf-code">404</span><div class="nf-line">${flatBars()}</div></div>`

const SOURCE_URL = 'https://github.com/Naveen-Boddepalli/hushscribe'

const GUIDES: [string, string][] = [
  ['/free-transcription-no-upload/', 'Free transcription, no upload'],
  ['/mp4-to-srt/', 'MP4 to SRT'],
  ['/transcribe-audio-offline/', 'Transcribe audio offline'],
  ['/add-captions-to-video-free/', 'Add captions to video'],
  ['/auto-captions-for-reels/', 'Captions for Reels and Shorts'],
  ['/privacy/', 'Privacy'],
]

/** JSON-LD for the app itself, on the landing page. */
const appSchema = (site: string) =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Hushscribe',
    url: site + APP_PATH,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any (runs in a web browser)',
    browserRequirements: 'Requires a modern browser. WebGPU recommended.',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    description: 'Free, private transcription, subtitles and captioned video that run entirely in your browser.',
  })

export function renderPage(p: Page, site: string): string {
  const url = site + (p.path === '/404.html' ? '/' : p.path)
  const faqs = p.faqs?.length
    ? `<section class="faq"><h2>Questions, answered</h2>${p.faqs.map((f) => `<details><summary>${esc(f.q)}${icon('chevron')}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`
    : ''
  const cta = `<a class="cta" href="${APP_PATH}">${esc(p.cta ?? 'Open Hushscribe')}</a>`
  const popular = LANGS.slice(0, 12)
    .map((l) => `<a href="/transcribe/${l.slug}/">${l.name}</a>`)
    .join('')
  const landing = p.path === '/'
  const notFound = p.path === '/404.html'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
${p.path === '/404.html' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#09090e" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f6f6fa" media="(prefers-color-scheme: light)">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Hushscribe">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/site.css">
${p.path === '/' ? `<script type="application/ld+json">${appSchema(site)}</script>` : ''}
</head>
<body>
<div class="bg" aria-hidden="true"><div class="bg-silk"><i></i><i></i><i></i><i></i><i></i></div></div>
<header class="top"><div class="wrap"><a class="brand" href="/">${logo()}<span>Hushscribe</span></a><nav><a href="/transcribe/">Languages</a><a href="/privacy/">Privacy</a><a class="cta small" href="${APP_PATH}">Open app</a></nav></div></header>
<div class="hero-bg">
<div class="grid-lines" aria-hidden="true"></div>
<div class="wrap">
<section class="hero">
<span class="eyebrow">${icon(notFound ? 'audio' : 'sparkles', 15)} ${notFound ? '404 · Silence detected' : landing ? 'Whisper AI, running on your device' : 'Free · Private · No upload'}</span>
${notFound ? NOT_FOUND_ART : ''}
<h1>${esc(p.h1)}</h1>
<p class="lede">${esc(p.lede)}</p>
<div class="actions">${cta}${landing ? '<a class="ghost-btn" href="#how">How it works</a>' : ''}${notFound ? '<a class="ghost-btn" href="/">Back to home</a>' : ''}</div>
${notFound ? '' : TRUST}
${landing ? MOCKUP : ''}
</section>
</div>
</div>
<main>
${p.body}
${faqs}
${p.body && !notFound ? `<section class="end"><h2>Ready when you are</h2><p>Open the app, drop in a file and watch the transcript appear. Nothing to install, nothing to sign up for.</p>${cta}</section>` : ''}
</main>
<footer>
<div class="wrap">
<div><a class="brand" href="/">${logo(26)}<span>Hushscribe</span></a><p>Free, private transcription, subtitles and captioned video. Everything runs in your browser.</p><p><a class="footer-source" href="${SOURCE_URL}">Open source on GitHub →</a></p></div>
<div><h4>Guides</h4><ul>${GUIDES.map(([href, label]) => `<li><a href="${href}">${label}</a></li>`).join('')}</ul></div>
<div><h4>Languages</h4><div class="footer-langs">${popular}<a href="/transcribe/">All languages →</a></div></div>
<p class="footer-fine">Speech recognition by OpenAI Whisper (MIT). Speaker models: pyannote (MIT) and WeSpeaker (CC BY 4.0). No accounts, no analytics, no tracking. <a href="/privacy/">Privacy</a></p>
</div>
</footer>
</body>
</html>
`
}

export function renderSitemap(paths: string[], site: string): string {
  const urls = paths.map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export const renderRobots = (site: string) => `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`
