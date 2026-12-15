/**
 * What the edits changed in the tags, for the inspector's hints in the edits display ("Highlight changes", key G): per
 * key whether it was added, changed or removed, and what it was before. For one feature or for several, where a key
 * is named by what happened to it over all of them. Pure: no React.
 */
import { m } from '@osm-editor-kit/maid-i18n'
import type { Tags } from '@osm-editor-kit/maid-presets'
import { tagDiffRows } from './tag-diff.ts'

export type TagChangeKind = 'added' | 'changed' | 'removed'

export type TagChange = {
  readonly kind: TagChangeKind
  /** The values before the edits: one for one feature, the distinct ones for several; none for an added tag */
  readonly before: readonly string[]
}

/** What the edits changed in a field, and in words (ChangeDot) */
export type FieldChange = { readonly kind: TagChangeKind; readonly text: string }

/** The changed keys; a key that is as it was is absent */
export type TagChanges = ReadonlyMap<string, TagChange>

/**
 * The changes between each feature's tags before the edits and now (`before` and `after` in the same order). Several
 * features: `added` or `removed` when that is all that happened to the key and no feature (still) has another value,
 * else `changed`.
 */
export function tagChangesOf(before: readonly Tags[], after: readonly Tags[]): TagChanges {
  const found = new Map<string, { kinds: Set<string>; before: Set<string> }>()
  after.forEach((tags, index) => {
    for (const row of tagDiffRows(before[index] ?? {}, tags)) {
      const entry = found.get(row.key) ?? { kinds: new Set(), before: new Set() }
      found.set(row.key, entry)
      entry.kinds.add(row.kind)
      if (row.kind === 'removed') entry.before.add(row.value)
      if (row.kind === 'changed') entry.before.add(row.before)
    }
  })
  const changes = new Map<string, TagChange>()
  for (const [key, entry] of found) {
    const [only] = entry.kinds
    if (entry.kinds.size === 1 && only === 'unchanged') continue
    const kind =
      entry.kinds.size === 1 && (only === 'added' || only === 'removed') ? only : 'changed'
    changes.set(key, { kind, before: [...entry.before] })
  }
  return changes
}

/** A change in words, for a title and a screen reader: "Changed, before: 50" */
export function tagChangeText(change: TagChange): string {
  if (change.kind === 'added') return m.ui_change_added()
  const before = change.before.join(', ')
  if (change.kind === 'removed') return m.ui_change_removed({ before })
  // several features: some got the tag, the others had it and kept it, so there is no earlier value to name
  return before === '' ? m.ui_change_changed() : m.ui_change_changed_from({ before })
}

/**
 * The change of a field from those of its keys: `added` when the field had no value before, `removed` when it has none
 * now, else `changed`. The text names the key on each line, except for a field whose own key is all that changed.
 *
 * `keys`: the field's keys, the removed ones too. `features`: each feature's tags now.
 */
export function fieldChangeOf(
  field: { key?: string },
  keys: readonly string[],
  changes: TagChanges,
  features: readonly Tags[],
): FieldChange | undefined {
  const changed = keys.flatMap((key) => {
    const change = changes.get(key)
    return change === undefined ? [] : [{ key, change }]
  })
  const first = changed[0]
  if (first === undefined) return undefined
  const kinds = new Set(changed.map(({ change }) => change.kind))
  // a key of the field that has a value and was not edited: the field was there before, and still is
  const kept = keys.some(
    (key) => !changes.has(key) && features.some((tags) => (tags[key] ?? '') !== ''),
  )
  const kind = kinds.size === 1 && !kept ? first.change.kind : 'changed'
  const text =
    changed.length === 1 && first.key === field.key
      ? tagChangeText(first.change)
      : changed.map(({ key, change }) => `${key}: ${tagChangeText(change)}`).join('\n')
  return { kind, text }
}
