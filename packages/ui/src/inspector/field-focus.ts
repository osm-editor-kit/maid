import type { FieldFocus } from './fields/shared.ts'

/** What the field list knows: the control with the focus, the one under the pointer, and which of the two came last */
export type FieldPointers = {
  focused: FieldFocus | null
  hovered: FieldFocus | null
  latest: 'focused' | 'hovered'
}

/**
 * The control the map shows: the one the person went to last, the other one when that one has nothing to show on the
 * map (`shows`). So a hover answers while another field has the focus, the pointer on its way over the list does not
 * take away what the focused field shows, and typing brings the focused field back. An option button under the pointer
 * previews its own value, whatever has the focus.
 */
export function shownFieldFocus(
  { focused, hovered, latest }: FieldPointers,
  shows: (focus: FieldFocus) => boolean,
): FieldFocus | null {
  if (hovered?.option) return hovered
  const order = latest === 'hovered' ? [hovered, focused] : [focused, hovered]
  return order.find((focus) => focus !== null && shows(focus)) ?? null
}
