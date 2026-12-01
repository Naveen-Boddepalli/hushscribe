// Renders the PWA icons and the social share image from SVG/HTML with the
// installed Google Chrome. Run with `npm run images` after changing the logo.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const BLUE = '#3a5bd9'
// The logo glyph from public/favicon.svg, on a 64×64 grid.
const GLYPH = `<g fill="#fff"><rect x="14" y="26" width="5" height="12" rx="2.5"/><rect x="23" y="18" width="5" height="28" rx="2.5"/><rect x="32" y="22" width="5" height="20" rx="2.5"/><rect x="41" y="28" width="5" height="8" rx="2.5"/></g><rect x="14" y="48" width="36" height="4" rx="2" fill="#fff" opacity=".7"/>`

/** rounded: the favicon look; full-bleed with the glyph scaled into the safe zone for maskable/Apple. */
const iconSvg = (size, { rounded = true, scale = 1 } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
  <rect width="64" height="64" ${rounded ? 'rx="14"' : ''} fill="${BLUE}"/>
  <g transform="translate(32 33) scale(${scale}) translate(-32 -35)">${GLYPH}</g>
</svg>`

const page = (body, w, h, bg = 'transparent') =>
  `<!doctype html><html><head><style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}</style></head><body>${body}</body></html>`

const OG = `
<div style="box-sizing:border-box;width:1200px;height:630px;padding:72px 80px;background:#141317;color:#ecebef;
  font-family:-apple-system,system-ui,'Segoe UI',sans-serif;display:flex;flex-direction:column;justify-content:space-between">
  <div style="display:flex;align-items:center;gap:18px;font-size:40px;font-weight:700">${iconSvg(64)}Hushscribe</div>
  <div style="font-size:68px;line-height:1.08;font-weight:750;letter-spacing:-0.02em;max-width:980px">
    Transcripts and subtitles that never leave your device
  </div>
  <div style="display:flex;gap:14px;font-size:28px;color:#a19dab">
    ${['Free', 'No upload', 'No signup', 'Works offline']
      .map((t) => `<span style="border:2px solid #2d2b33;border-radius:999px;padding:8px 22px">${t}</span>`)
      .join('')}
  </div>
</div>`

const out = new URL('../public/', import.meta.url)
await mkdir(new URL('icons/', out), { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ deviceScaleFactor: 1 })
const tab = await ctx.newPage()

const shots = [
  ['icons/icon-192.png', 192, 192, iconSvg(192)],
  ['icons/icon-512.png', 512, 512, iconSvg(512)],
  // Maskable: full bleed, glyph inside the central 80% safe circle.
  ['icons/maskable-512.png', 512, 512, iconSvg(512, { rounded: false, scale: 0.72 })],
  // iOS rounds the corners itself and shows transparency as black.
  ['icons/apple-touch-icon.png', 180, 180, iconSvg(180, { rounded: false, scale: 0.85 })],
  ['og.png', 1200, 630, OG],
]
for (const [file, w, h, body] of shots) {
  await tab.setViewportSize({ width: w, height: h })
  await tab.setContent(page(body, w, h))
  await tab.screenshot({ path: new URL(file, out).pathname, omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } })
  console.log('wrote public/' + file)
}
await browser.close()
