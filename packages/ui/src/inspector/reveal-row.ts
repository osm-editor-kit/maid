/**
 * Brings a field row of the inspector into view, focuses its control and lets it flash: for a field picked from the
 * field search that is shown already, and for an attribute of a module's checklist (the TILDA section) that has a row.
 */

/** Two short pulses of a blue ring; a still ring for a person who asked for less motion */
export function revealFieldRow(row: HTMLElement) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  row.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
  // a text input first; a field of buttons only (a radio) gets its first button
  const control =
    row.querySelector<HTMLElement>('input, textarea, select') ??
    row.querySelector<HTMLElement>('button')
  control?.focus({ preventScroll: true })
  const ring = '0 0 0 2px rgb(59 130 246 / 0.9), 0 0 0 6px rgb(59 130 246 / 0.25)'
  row.animate([{ boxShadow: ring }, { boxShadow: '0 0 0 0 rgb(59 130 246 / 0)' }], {
    duration: still ? 1600 : 700,
    iterations: still ? 1 : 2,
    easing: 'ease-out',
  })
}

/**
 * The row of the field for `key` in `within` (the inspector), revealed; false when no shown row has the key (a row in a
 * folded section is not shown). The first in the inspector's order: a field's own row comes before the sides of a
 * later one.
 */
export function revealFieldKey(key: string, within: ParentNode = document): boolean {
  const rows = within.querySelectorAll<HTMLElement>('[data-focus-key]')
  const row = [...rows].find(
    (element) => element.dataset.focusKey === key && element.getClientRects().length > 0,
  )
  if (!row) return false
  revealFieldRow(row)
  return true
}
