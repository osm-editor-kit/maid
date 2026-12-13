/** The keys that select the previous and the next way of the chain, as the tooltips show them (shortcut-label.ts) */
export const PREVIOUS_WAY_SHORTCUT = 'Ctrl+←'
export const NEXT_WAY_SHORTCUT = 'Ctrl+→'
/** The same keys for `aria-keyshortcuts`, in its own key names */
export const PREVIOUS_WAY_ARIA_KEYS = 'Control+ArrowLeft'
export const NEXT_WAY_ARIA_KEYS = 'Control+ArrowRight'

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & {
  readonly target: EventTarget | null
}

/**
 * The step a key asks for: -1 for Ctrl+←, 1 for Ctrl+→ (Tobias, 2026-12-13), undefined for any other key. Not in a
 * text field, where Ctrl+arrow moves the caret by a word.
 */
export function wayStepOf(event: KeyLike): -1 | 1 | undefined {
  if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return undefined
  if (isTyping(event.target)) return undefined
  if (event.key === 'ArrowLeft') return -1
  if (event.key === 'ArrowRight') return 1
  return undefined
}

function isTyping(target: EventTarget | null) {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}
