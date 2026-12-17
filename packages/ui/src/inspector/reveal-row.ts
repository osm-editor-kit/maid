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
 * The shown row for `key` in `within` (the fields of the inspector): the row with that key, else the row of the field
 * that has it among its keys (`fieldId`). The first in the inspector's order: a field's own row comes before the sides
 * of a later one.
 */
export function rowForKey(within: ParentNode, key: string, fieldId: string | undefined) {
  const shown = (element: HTMLElement) => element.getClientRects().length > 0
  // a side's word in the title line has the side's key too, for the map, but not its control (SidedField.tsx)
  const keyed = [...within.querySelectorAll<HTMLElement>('[data-focus-key]:not([data-side-title])')]
  const rows = [...within.querySelectorAll<HTMLElement>('[data-field-id]')]
  return (
    keyed.find((element) => element.dataset.focusKey === key && shown(element)) ??
    rows.find((element) => element.dataset.fieldId === fieldId && shown(element))
  )
}
