import { describe, expect, it } from 'bun:test'
import { tagChangesOf } from '../../tag-changes.ts'
import { removedWithoutRow, withTagChanges } from './tag-hints.ts'
import { sideLayout, sideSheetRows, splitBoth } from './tag-sides.ts'
import { NO_TAG_ROWS, rowsFromTags } from './tags.ts'

type Tags = Record<string, string>
const rowsOf = (tags: Tags) => rowsFromTags(tags, NO_TAG_ROWS).rows
const sideRowsOf = (tags: Tags) =>
  sideLayout(splitBoth(tags)).groups.flatMap((group) => sideSheetRows(group.rows, group.group))
const kindsOf = (row: { cells: Record<string, { change?: { kind: string } }> } | undefined) =>
  Object.fromEntries(
    Object.entries(row?.cells ?? {}).flatMap(([col, cell]) =>
      cell.change ? [[col, cell.change.kind]] : [],
    ),
  )

describe('withTagChanges', () => {
  it('tints the value of a changed tag, key and value of an added one, and keeps the other rows', () => {
    const after = { highway: 'residential', maxspeed: '30', name: 'New' }
    const rows = rowsOf(after)
    const hinted = withTagChanges(
      rows,
      tagChangesOf([{ highway: 'residential', maxspeed: '50' }], [after]),
    )
    expect(hinted.map((row) => [row.label, kindsOf(row)])).toEqual([
      ['highway', {}],
      ['maxspeed', { value: 'changed' }],
      ['name', { key: 'added', value: 'added' }],
    ])
    expect(hinted[0]).toBe(rows[0]!)
    expect(hinted[1]?.cells.value?.change?.text).toBe('Changed, before: 50')
  })

  it('the sides view: each side by its own change, a removed side in its empty cell', () => {
    const before = { 'cycleway:both': 'no' }
    const after = { 'cycleway:left': 'lane' }
    const [row] = withTagChanges(
      sideRowsOf(after),
      tagChangesOf([splitBoth(before)], [splitBoth(after)]),
    )
    expect(kindsOf(row)).toEqual({ value: 'changed', right: 'removed' })
    expect(row?.cells.right?.change?.before).toBe('no')
  })
})

describe('removedWithoutRow', () => {
  it('lists a removed tag with its value before, not one whose row is still there', () => {
    const before = { highway: 'residential', surface: 'asphalt', lit: 'yes' }
    const rows = rowsOf({ highway: 'residential', lit: 'yes' })
    expect(removedWithoutRow(rows, [before], [{ highway: 'residential' }], false)).toEqual({
      surface: 'asphalt',
    })
  })

  it('the sides view: a removed :both as it was stored, and nothing while a side has a row', () => {
    const before = { 'cycleway:both': 'no' }
    expect(removedWithoutRow([], [before], [{}], true)).toEqual(before)
    const after = { 'cycleway:left': 'lane' }
    expect(removedWithoutRow(sideRowsOf(after), [before], [after], true)).toEqual({})
  })
})
