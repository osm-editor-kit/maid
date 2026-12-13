/**
 * What a cell offers to take over from the other ways (Tobias, 2026-12-13): the values the other ways have for the
 * row's key, as they would be written into this cell. Pure.
 *
 * A value is turned into the chain's direction from its own way, and from there into the direction of the way it is
 * written to (mirror.ts), so `oneway=-1` from a way that points the other way arrives as `yes`. The values are offered
 * once each: the selected way's first, then those of the nearest ways.
 */
import { mirrorValue } from './mirror.ts'
import { storedKeyOf } from './plan.ts'
import type { Row } from './rows.ts'
import type { Column } from './types.ts'

/** A value turned between a column's stored direction and the chain's direction (the same both ways) */
function turned(column: Column, row: Row, value: string): string {
  if (!column.reversed) return value
  return mirrorValue(storedKeyOf(row.key, true, column.tags), value, column.tags)
}

/** A value to take over, as written into the cell, and the ways that have it */
export type TakeOption = { readonly value: string; readonly ids: readonly string[] }

/**
 * The values the cell of `targetId` in `row` can take over, as written into it: none that it has already. The
 * reference's value first, then the others by their distance to the target column.
 */
export function takeOptions(
  columns: readonly Column[],
  row: Row,
  targetId: string,
  referenceId: string,
): TakeOption[] {
  const targetIndex = columns.findIndex((column) => column.id === targetId)
  const target = columns[targetIndex]
  if (!target) return []
  const current = row.cells[targetId]?.value ?? ''
  const sources = columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.id !== targetId)
    .sort((a, b) => {
      if (a.column.id === referenceId) return -1
      if (b.column.id === referenceId) return 1
      return Math.abs(a.index - targetIndex) - Math.abs(b.index - targetIndex) || a.index - b.index
    })
  const options = new Map<string, string[]>()
  for (const { column } of sources) {
    const value = row.cells[column.id]?.value
    if (value === undefined || value === '') continue
    const written = turned(target, row, turned(column, row, value))
    if (written === current) continue
    options.set(written, [...(options.get(written) ?? []), column.id])
  }
  return [...options].map(([value, ids]) => ({ value, ids }))
}
