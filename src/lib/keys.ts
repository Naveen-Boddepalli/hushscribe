/** ⌘ on Apple devices, Ctrl elsewhere, for showing shortcuts. */
export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

/** True when a key press belongs to a text field or other control, not to the app. */
export function isTyping(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
}

/** True when the key press lands on something that uses Space itself (a button, link or field). */
export function ownsSpace(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null
  return isTyping(t) || !!t?.closest('button, a, [role="button"], [role="tab"], [role="menuitem"], [role="option"], summary, dialog, video, audio')
}
