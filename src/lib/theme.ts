import { useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'dark' | 'light'
const KEY = 'hushscribe.theme'
const media = () => window.matchMedia('(prefers-color-scheme: light)')

export const storedTheme = (): ThemeChoice => {
  const v = localStorage.getItem(KEY)
  return v === 'dark' || v === 'light' ? v : 'system'
}

/** Set data-theme on <html>. Dark is the default look; "system" follows the OS. */
export function applyTheme(choice: ThemeChoice = storedTheme()) {
  const light = choice === 'light' || (choice === 'system' && media().matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f6f6fa' : '#09090e')
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(storedTheme)
  useEffect(() => {
    applyTheme(choice)
    if (choice !== 'system') return
    const m = media()
    const on = () => applyTheme('system')
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [choice])
  return [
    choice,
    (c) => {
      localStorage.setItem(KEY, c)
      setChoice(c)
    },
  ]
}

/** Changes whenever the resolved theme flips, so canvas drawings that read CSS colours can redraw. */
export function useResolvedTheme(): string {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'dark')
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(document.documentElement.dataset.theme ?? 'dark'))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  return theme
}
