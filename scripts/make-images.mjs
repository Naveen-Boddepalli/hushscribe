// Renders the PWA icons and the social share image from SVG/HTML with the
// installed Google Chrome. Run with `npm run images` after changing the logo.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

// The brand gradient, as in the app (indigo to violet).
const GRADIENT = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c7bff"/><stop offset="1" stop-color="#a76dff"/></linearGradient></defs>`
// The logo glyph from public/favicon.svg, on a 64×64 grid.
const GLYPH = `<g fill="#fff"><rect x="14" y="26" width="5" height="12" rx="2.5"/><rect x="23" y="18" width="5" height="28" rx="2.5"/><rect x="32" y="22" width="5" height="20" rx="2.5"/><rect x="41" y="28" width="5" height="8" rx="2.5"/></g><rect x="14" y="48" width="36" height="4" rx="2" fill="#fff" opacity=".7"/>`

/** rounded: the favicon look; full-bleed with the glyph scaled into the safe zone for maskable/Apple. */
const iconSvg = (size, { rounded = true, scale = 1 } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
  ${GRADIENT}<rect width="64" height="64" ${rounded ? 'rx="14"' : ''} fill="url(#g)"/>
  <g transform="translate(32 33) scale(${scale}) translate(-32 -35)">${GLYPH}</g>
</svg>`

const page = (body, w, h, bg = 'transparent') =>
  `<!doctype html><html><head><style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}</style></head><body>${body}</body></html>`

const OG = `
<div style="position:relative;overflow:hidden;box-sizing:border-box;width:1200px;height:630px;padding:72px 80px;background:#09090e;color:#ececf3;
  font-family:'Inter Variable',Inter,-apple-system,system-ui,'Segoe UI',sans-serif;display:flex;flex-direction:column;justify-content:space-between">
  <div style="position:absolute;inset:0;background:radial-gradient(ellipse 520px 420px at 380px -40px,rgba(91,99,255,.5),transparent 70%),radial-gradient(ellipse 520px 420px at 980px -20px,rgba(163,91,255,.45),transparent 70%)"></div>
  <div style="position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.06) 1px,transparent 1px);background-size:48px 48px;-webkit-mask-image:radial-gradient(ellipse 70% 70% at 50% 0%,#000 20%,transparent 75%)"></div>
  <div style="position:relative;display:flex;align-items:center;gap:18px;font-size:40px;font-weight:700;letter-spacing:-0.02em">${iconSvg(64)}Hushscribe</div>
  <div style="position:relative;font-size:70px;line-height:1.04;font-weight:760;letter-spacing:-0.04em;max-width:1000px">
    Transcripts and subtitles that <span style="background:linear-gradient(135deg,#8b94ff,#c094ff);-webkit-background-clip:text;color:transparent">never leave your device</span>
  </div>
  <div style="position:relative;display:flex;gap:14px;font-size:27px;color:#a3a3b5">
    ${['Free', 'No upload', 'No signup', 'Works offline']
      .map((t) => `<span style="border:1.5px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);border-radius:999px;padding:8px 22px">${t}</span>`)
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
