/**
 * The hints of the edits display in the Tags sheet: the rows with the change of each cell (SheetCellData.change), and
 * the removed tags that have no row any more, which the sheet lists under itself. Pure: no React, no DOM.
 */
import type { Tags } from '@osm-editor-kit/maid-presets'
import { tagChangesOf, tagChangeText, type TagChange, type TagChanges } from '../../tag-changes.ts'
import type { ColId, SheetRow } from '../types.ts'
import { keyOfPattern, SIDE_TOKEN, splitBoth } from './tag-sides.ts'
import { rowKey } from './tags.ts'

/** The tags each value cell of a row stands for, by column: one, or a side's own key on a row of a side group */
function keysOfRow(row: SheetRow): readonly { col: ColId; key: string }[] {
  const key = rowKey(row)
  if (key === '') return []
  if (!key.includes(SIDE_TOKEN)) return [{ col: 'value', key }]
  return [
    { col: 'value', key: keyOfPattern(key, 'left') },
    { col: 'right', key: keyOfPattern(key, 'right') },
  ]
}

function withChange(row: SheetRow, col: ColId, change: TagChange): SheetRow {
  const cell = row.cells[col] ?? { value: { kind: 'value' as const, text: '' } }
  const hint = { kind: change.kind, text: tagChangeText(change), before: change.before.join(', ') }
  return { ...row, cells: { ...row.cells, [col]: { ...cell, change: hint } } }
}

/**
 * The rows with their changes: the value cell of each changed tag, and the key cell too when the tag was added. A row
 * without a change is the same object, so its cells are not drawn again.
 */
export function withTagChanges(rows: readonly SheetRow[], changes: TagChanges): SheetRow[] {
  return rows.map((row) => {
    const keys = keysOfRow(row)
    let next = row
    for (const { col, key } of keys) {
      const change = changes.get(key)
      if (change === undefined) continue
      next = withChange(next, col, change)
      if (keys.length === 1 && change.kind === 'added') next = withChange(next, 'key', change)
    }
    return next
  })
}

/**
 * The removed tags that no row shows, as they were stored, with their value before (several features: the distinct
 * values). `sides`: the sides view, where `cycleway:both` was shown as two sides, so it counts as removed only when
 * both are gone and neither has a row.
 */
export function removedWithoutRow(
  rows: readonly SheetRow[],
  before: readonly Tags[],
  after: readonly Tags[],
  sides: boolean,
): Tags {
  const shown = new Set(rows.flatMap((row) => keysOfRow(row).map(({ key }) => key)))
  const removed: Record<string, string> = {}
  for (const [key, change] of tagChangesOf(before, after)) {
    if (change.kind !== 'removed') continue
    const parts = sides ? Object.keys(splitBoth({ [key]: 'x' })) : [key]
    if (parts.some((part) => shown.has(part))) continue
    removed[key] = change.before.join(', ')
  }
  return removed
}
