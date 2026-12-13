import { describe, expect, it } from 'bun:test'
import { buildRows, type Row } from './rows.ts'
import { takeOptions } from './take.ts'
import type { Column } from './types.ts'

const values = (...args: Parameters<typeof takeOptions>) =>
  takeOptions(...args).map((option) => option.value)

const columns: Column[] = [
  { id: 'A', reversed: false, tags: { highway: 'residential', surface: 'gravel' } },
  { id: 'R', reversed: false, tags: { highway: 'residential', surface: 'asphalt', oneway: 'yes' } },
  { id: 'B', reversed: false, tags: { highway: 'residential', surface: 'sett' } },
  { id: 'C', reversed: true, tags: { highway: 'unclassified', oneway: '-1' } },
]

function rowOf(key: string): Row {
  const row = buildRows(columns, { referenceId: 'R' })
    .flatMap((group) => group.rows)
    .find((item) => item.key === key)
  if (!row) throw new Error(`no row ${key}`)
  return row
}

describe('takeOptions', () => {
  it('offers the other ways’ values once each, the selected way’s first, then the nearest', () => {
    expect(values(columns, rowOf('surface'), 'C', 'R')).toEqual(['asphalt', 'sett', 'gravel'])
    expect(values(columns, rowOf('surface'), 'B', 'R')).toEqual(['asphalt', 'gravel'])
  })

  it('leaves out the value the cell has already', () => {
    expect(values(columns, rowOf('highway'), 'A', 'R')).toEqual(['unclassified'])
    expect(values(columns, rowOf('highway'), 'C', 'R')).toEqual(['residential'])
  })

  it('turns a value into the direction of the way it is written to', () => {
    // C points the other way: its oneway=-1 is the chain's yes, and yes is written to C as -1
    expect(values(columns, rowOf('oneway'), 'A', 'R')).toEqual(['yes'])
    expect(values(columns, rowOf('oneway'), 'C', 'R')).toEqual([])
    expect(values(columns, rowOf('oneway'), 'B', 'R')).toEqual(['yes'])
  })

  it('names the ways that have each value', () => {
    expect(takeOptions(columns, rowOf('highway'), 'A', 'R')).toEqual([
      { value: 'unclassified', ids: ['C'] },
    ])
    expect(takeOptions(columns, rowOf('highway'), 'C', 'R')).toEqual([
      { value: 'residential', ids: ['R', 'B', 'A'] },
    ])
  })

  it('offers nothing for an unknown column', () => {
    expect(values(columns, rowOf('surface'), 'X', 'R')).toEqual([])
  })
})
