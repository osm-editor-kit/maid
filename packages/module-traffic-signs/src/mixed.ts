/**
 * Several ways whose signs differ: what the field lists, and what a choice writes. Pure.
 *
 * The way's field covers three keys (`traffic_sign` and its two directions), and they are read together: a way with
 * only `traffic_sign:forward` has a sign, so it is not among the ways without one, and a choice sets all three keys, so
 * no sign of another key stays behind on some of the ways.
 */
import type { FieldTagEdit, TagVariant } from '@osm-editor-kit/maid-ui'

/** The keys in the order the list shows them: the directions first, as the split field does */
export function shownValues(
  variant: TagVariant,
  keys: readonly string[],
): { key: string; value: string }[] {
  return keys.flatMap((key) => {
    const value = variant.values[key]
    return value ? [{ key, value }] : []
  })
}

/** The edits that give every way exactly these values of the field's keys: the other keys of the field go */
export function takeOverEdits(
  values: Readonly<Record<string, string>>,
  keys: readonly string[],
): FieldTagEdit[] {
  return keys.map((key) => ({ key, value: values[key] || undefined }))
}
