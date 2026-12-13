import { describe, expect, test } from 'bun:test'
import { alikeCount, buildRows, groupOf, hideAlike, type RowGroup } from './rows.ts'
import type { Column, Tags } from './types.ts'

const reference: Column = {
  id: 'R',
  reversed: false,
  tags: {
    name: 'Mill Road',
    highway: 'residential',
    surface: 'asphalt',
    'cycleway:left': 'lane',
    lit: 'yes',
  },
}
const second: Column = {
  id: 'S',
  reversed: false,
  tags: {
    highway: 'residential',
    surface: 'paving_stones',
    maxspeed: '30',
    'parking:left': 'parallel',
  },
}
const reversed: Column = {
  id: 'T',
  reversed: true,
  tags: { highway: 'residential', 'cycleway:right': 'lane' },
}

function keysOf(groups: RowGroup[]): string[] {
  return groups.flatMap((group) => group.rows.map((row) => row.key))
}

describe('groupOf', () => {
  test('the groups of the Tags sheet: the side groups, a meta prefix included, and plain for the rest', () => {
    const expected: [string, string][] = [
      ['name', 'plain'],
      ['highway', 'plain'],
      ['maxspeed:forward', 'plain'],
      ['bicycle_road', 'plain'],
      ['sidewalk:left', 'sidewalk'],
      ['cycleway:left', 'cycleway'],
      ['source:cycleway:both:width', 'cycleway'],
      ['parking:left', 'parking'],
      ['note', 'plain'],
    ]
    for (const [key, group] of expected) {
      expect([key, groupOf(key)]).toEqual([key, group])
    }
  })
})

describe('buildRows', () => {
  test('the union of the keys: the plain keys first, then the side groups, the empty ones hidden', () => {
    const groups = buildRows([reference, second], { referenceId: 'R' })
    expect(groups.map((group) => group.id)).toEqual(['plain', 'cycleway', 'parking'])
    expect(keysOf(groups)).toEqual([
      'highway',
      'lit',
      'maxspeed',
      'name',
      'surface',
      'cycleway:left',
      'parking:left',
    ])
  })

  test('a row differs when a column is different, added or missing; the group counts them', () => {
    const groups = buildRows([reference, second], { referenceId: 'R' })
    const plain = groups.find((group) => group.id === 'plain')
    const byKey = new Map(plain?.rows.map((row) => [row.key, row]))
    expect(byKey.get('highway')?.differs).toBe(false)
    expect(byKey.get('surface')?.differs).toBe(true)
    expect(byKey.get('lit')?.differs).toBe(true)
    expect(byKey.get('maxspeed')?.differs).toBe(true)
    expect(plain?.differing).toBe(4)
  })

  test('onlyDiffering keeps the rows that differ, and the count stays', () => {
    const groups = buildRows([reference, second], { referenceId: 'R', onlyDiffering: true })
    expect(keysOf(groups)).toEqual([
      'lit',
      'maxspeed',
      'name',
      'surface',
      'cycleway:left',
      'parking:left',
    ])
    expect(groups.find((group) => group.id === 'plain')?.differing).toBe(4)
  })

  test('alikeCount counts what hideAlike hides', () => {
    const all = buildRows([reference, second], { referenceId: 'R' })
    const shown = hideAlike(all, false)
    const rowsOf = (groups: readonly RowGroup[]) =>
      groups.reduce((sum, group) => sum + group.rows.length, 0)
    expect(alikeCount(all, false)).toBe(rowsOf(all) - rowsOf(shown))
    expect(alikeCount(all, false)).toBeGreaterThan(0)
  })

  test('every cell carries its state: the reference, same, missing, added', () => {
    const groups = buildRows([reference, second], { referenceId: 'R' })
    const road = groups.find((group) => group.id === 'plain')
    const surface = road?.rows.find((row) => row.key === 'surface')
    expect(surface?.cells.R?.state).toBe('reference')
    expect(surface?.cells.S?.state).toBe('different')
    expect(surface?.cells.S?.value).toBe('paving_stones')
    const lit = road?.rows.find((row) => row.key === 'lit')
    expect(lit?.cells.S?.state).toBe('missing')
    const maxspeed = road?.rows.find((row) => row.key === 'maxspeed')
    expect(maxspeed?.cells.R?.state).toBe('empty')
    expect(maxspeed?.cells.S?.state).toBe('added')
  })

  test('a reversed column shows its directional keys mirrored, with the dependent marker', () => {
    const groups = buildRows([reference, reversed], { referenceId: 'R' })
    const cycling = groups.find((group) => group.id === 'cycleway')
    expect(cycling?.rows.map((row) => row.key)).toEqual(['cycleway:left'])
    const row = cycling?.rows[0]
    expect(row?.cells.T).toEqual({ state: 'same', dependent: true, value: 'lane' })
    expect(row?.differs).toBe(false)
  })

  test('the reference is an id of the columns; without it, the rows still come out', () => {
    const groups = buildRows([reference, second], { referenceId: 'nope' })
    const road = groups.find((group) => group.id === 'plain')
    expect(road?.rows.find((row) => row.key === 'highway')?.cells.R?.state).toBe('added')
  })
})

describe('buildRows with before: highlight changes', () => {
  const now: Column = {
    id: 'A',
    reversed: false,
    tags: { highway: 'residential', surface: 'asphalt', maxspeed: '30' },
  }
  const other: Column = { id: 'B', reversed: false, tags: { highway: 'residential' } }
  const before = new Map<string, Tags | null>([
    ['A', { highway: 'residential', surface: 'sett', lit: 'yes' }],
    ['B', { highway: 'residential' }],
  ])

  function rowOf(groups: RowGroup[], key: string) {
    return groups.flatMap((group) => group.rows).find((row) => row.key === key)
  }

  test('a changed value, an added key, a removed key as its own row, an unchanged key', () => {
    const groups = buildRows([now, other], { referenceId: 'A', before })
    expect(rowOf(groups, 'surface')?.changes?.A).toEqual({
      kind: 'modified',
      before: 'sett',
      after: 'asphalt',
    })
    expect(rowOf(groups, 'maxspeed')?.changes?.A).toEqual({ kind: 'created', after: '30' })
    const lit = rowOf(groups, 'lit')
    expect(lit?.removed).toBe(true)
    expect(lit?.changed).toBe(true)
    expect(lit?.changes?.A).toEqual({ kind: 'deleted', before: 'yes' })
    expect(lit?.changes?.B).toBeUndefined()
    const highway = rowOf(groups, 'highway')
    expect(highway?.changed).toBe(false)
    expect(highway?.removed).toBe(false)
    expect(highway?.changes?.B?.kind).toBe('unchanged')
  })

  test('the group counts the changed rows, and only changed rows filters by them', () => {
    const all = buildRows([now, other], { referenceId: 'A', before })
    expect(all.find((group) => group.id === 'plain')?.changed).toBe(3)
    const only = buildRows([now, other], { referenceId: 'A', before, onlyDiffering: true })
    expect(keysOf(only).sort()).toEqual(['lit', 'maxspeed', 'surface'])
  })

  test('a way new in this session: every key is added', () => {
    const groups = buildRows([now], {
      referenceId: 'A',
      before: new Map<string, Tags | null>([['A', null]]),
    })
    expect(rowOf(groups, 'highway')?.changes?.A?.kind).toBe('created')
    expect(rowOf(groups, 'lit')).toBeUndefined()
  })

  test('a reversed column compares its removed keys in the same direction', () => {
    const reversedNow: Column = { id: 'T', reversed: true, tags: { highway: 'residential' } }
    const groups = buildRows([reversedNow], {
      referenceId: 'R',
      before: new Map<string, Tags | null>([
        ['T', { highway: 'residential', 'cycleway:right': 'lane' }],
      ]),
    })
    const row = rowOf(groups, 'cycleway:left')
    expect(row?.removed).toBe(true)
    expect(row?.changes?.T).toEqual({ kind: 'deleted', before: 'lane' })
  })

  test('without before: no changes', () => {
    const groups = buildRows([now], { referenceId: 'A' })
    expect(rowOf(groups, 'surface')?.changes).toBeUndefined()
    expect(rowOf(groups, 'lit')).toBeUndefined()
  })
})
