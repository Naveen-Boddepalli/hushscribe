import { APP_PATH, LANGS, type Page } from './content.ts'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const LOGO = `<svg viewBox="0 0 64 64" width="28" height="28" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#3a5bd9"/><g fill="#fff"><rect x="14" y="26" width="5" height="12" rx="2.5"/><rect x="23" y="18" width="5" height="28" rx="2.5"/><rect x="32" y="22" width="5" height="20" rx="2.5"/><rect x="41" y="28" width="5" height="8" rx="2.5"/></g><rect x="14" y="48" width="36" height="4" rx="2" fill="#fff" opacity=".7"/></svg>`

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
    ? `<section class="faq"><h2>Questions</h2>${p.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`
    : ''
  const cta = `<a class="cta" href="${APP_PATH}">${esc(p.cta ?? 'Open Hushscribe')}</a>`
  const popular = LANGS.slice(0, 12)
    .map((l) => `<a href="/transcribe/${l.slug}/">${l.name}</a>`)
    .join(' · ')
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
<meta name="theme-color" content="#3a5bd9">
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
<header class="top"><a class="brand" href="/">${LOGO}<span>Hushscribe</span></a><nav><a href="/transcribe/">Languages</a><a href="/privacy/">Privacy</a><a class="cta small" href="${APP_PATH}">Open app</a></nav></header>
<main>
<section class="hero">
<h1>${esc(p.h1)}</h1>
<p class="lede">${esc(p.lede)}</p>
${cta}
<p class="fine">Free · No signup · Works offline after the first visit</p>
</section>
${p.body}
${faqs}
${p.body ? `<section class="end">${cta}</section>` : ''}
</main>
<footer>
<p><a href="/free-transcription-no-upload/">Free transcription, no upload</a> · <a href="/mp4-to-srt/">MP4 to SRT</a> · <a href="/transcribe-audio-offline/">Transcribe offline</a> · <a href="/add-captions-to-video-free/">Add captions to video</a> · <a href="/auto-captions-for-reels/">Captions for Reels</a></p>
<p>${popular} · <a href="/transcribe/">All languages</a></p>
<p class="fine">Speech recognition by OpenAI Whisper (MIT). Speaker models: pyannote (MIT) and WeSpeaker (CC BY 4.0). <a href="/privacy/">Privacy</a></p>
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
