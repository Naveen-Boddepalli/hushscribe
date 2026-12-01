// Open-licence caption fonts (SIL OFL 1.1), bundled so captions render the
// same everywhere and work offline. The browser fetches only the files a
// caption actually uses (one per script subset and weight).
import '@fontsource-variable/inter'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/lora'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/800.css'
import '@fontsource/anton'
import '@fontsource/bebas-neue'
import '@fontsource/bangers'
import { FONTS, fontCss, type CaptionStyle } from './captionStyle'

const SAMPLE = 'AaBbÉé0123'

/** Unique characters of some text, so the right script subsets get loaded. */
function charsOf(text: string): string {
  return [...new Set(text)].join('') || SAMPLE
}

/**
 * Make sure a style's font is ready before drawing on a canvas (canvas text
 * doesn't wait for web fonts; it silently uses a fallback).
 */
export async function loadFont(style: CaptionStyle, text = SAMPLE): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return
  const sample = charsOf(style.uppercase ? text.toUpperCase() : text)
  await document.fonts.load(fontCss(style, 40), sample).catch(() => {})
}

/** Fetch every bundled font once, so all styles work offline later. */
export function preloadFonts(): void {
  if (typeof document === 'undefined' || !document.fonts) return
  for (const f of FONTS)
    for (const w of f.weights) void document.fonts.load(`${w} 40px "${f.family}"`, SAMPLE).catch(() => {})
}
