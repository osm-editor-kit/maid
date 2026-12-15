import type { Field } from '@osm-editor-kit/maid-presets'

/**
 * The keys that are parts of another key: `cycleway:width` and `footway:width` are the two halves of the `width` of a
 * segregated foot and cycle path. A list, not a rule on the key: `camera:direction` or `roof:height` end like a field
 * of their own but are no part of it (review, 2026-12-15).
 */
const PARTS_OF_KEY: ReadonlyMap<string, readonly string[]> = new Map([
  ['width', ['cycleway:width', 'footway:width']],
])

/**
 * Whether `part` is a part of `whole` (PARTS_OF_KEY). The list shows a part as a sub row (`↳`) under its whole, the
 * way a field's directions or sub fields are shown (Tobias, 2026-12-15).
 */
export function isPartOf(whole: Field, part: Field): boolean {
  if (whole.key === undefined || part.key === undefined) return false
  return PARTS_OF_KEY.get(whole.key)?.includes(part.key) ?? false
}

/**
 * The parts of each field of the list, by the whole's id, in list order; a part goes under the first field of the
 * list it is a part of. A part whose whole is not in the list keeps its own row.
 */
export function partsOfFields(fields: readonly Field[]): Map<string, Field[]> {
  const parts = new Map<string, Field[]>()
  for (const field of fields) {
    const whole = fields.find((other) => isPartOf(other, field))
    if (!whole) continue
    parts.set(whole.id, [...(parts.get(whole.id) ?? []), field])
  }
  return parts
}
