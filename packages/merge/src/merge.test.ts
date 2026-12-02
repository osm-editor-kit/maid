import { describe, expect, test } from 'bun:test'
import {
  chooseAll,
  CLOSE_METRES,
  isGone,
  mergeElement,
  metresBetween,
  type Choice,
  type ElementMerge,
  type MergeInput,
  type State,
} from './merge.ts'
import type { OsmElement } from './types.ts'

/** Degrees of latitude for a distance in metres */
const north = (metres: number) => metres / 111_195

const node = (version: number, tags: Record<string, string>, lat = 52.4, lon = 13.4) =>
  ({ type: 'node', id: 1, version, tags, lat, lon }) satisfies OsmElement
const way = (
  version: number,
  nodes: number[],
  tags: Record<string, string> = { highway: 'path' },
) => ({ type: 'way', id: 2, version, tags, nodes }) satisfies OsmElement
const relation = (
  version: number,
  refs: number[],
  tags: Record<string, string> = { type: 'route' },
) =>
  ({
    type: 'relation',
    id: 3,
    version,
    tags,
    members: refs.map((ref) => ({ type: 'way' as const, ref, role: '' })),
  }) satisfies OsmElement
const gone = (version?: number): State => ({ deleted: true, ...(version ? { version } : {}) })

const merge = (input: Omit<MergeInput, 'key'>, choices: Record<string, Choice> = {}) => {
  const element = [input.base, input.mine, input.theirs].find(
    (state): state is OsmElement => state !== undefined && !isGone(state),
  )
  const key = element ? `${element.type[0]}${element.id}` : 'n1'
  return mergeElement({ key, ...input }, choices)
}

/** What a case expects: the conflict ids, whether a result is open, the result's main fields, the notes */
type Expect = {
  conflicts?: string[]
  open?: boolean
  same?: boolean
  result?: Partial<OsmElement> | 'deleted'
  notes?: string[]
}

function check(merged: ElementMerge, expected: Expect) {
  expect(merged.conflicts.map((conflict) => conflict.id)).toEqual(expected.conflicts ?? [])
  if (expected.open !== undefined) expect(merged.result === undefined).toBe(expected.open)
  if (expected.same !== undefined) expect(merged.same).toBe(expected.same)
  if (expected.result === 'deleted') expect(merged.result).toBe('deleted')
  else if (expected.result) expect(merged.result as OsmElement).toMatchObject(expected.result)
  if (expected.notes) expect(merged.notes.map((note): string => note.code)).toEqual(expected.notes)
}

describe('tags, per key', () => {
  const base = node(10, { amenity: 'toilets', fee: 'yes', wheelchair: 'yes' })
  const cases: [string, Omit<MergeInput, 'key'>, Expect][] = [
    [
      'only mine changed a key: mine',
      { base, mine: node(10, { ...base.tags, fee: 'no' }), theirs: node(11, base.tags) },
      { result: { version: 11, tags: { ...base.tags, fee: 'no' } }, same: false, notes: [] },
    ],
    [
      'only theirs changed a key: theirs, with a note',
      { base, mine: base, theirs: node(11, { ...base.tags, fee: 'no' }) },
      { result: { tags: { ...base.tags, fee: 'no' } }, same: true, notes: ['server_tags'] },
    ],
    [
      'different keys on both sides: both kept',
      {
        base,
        mine: node(10, { ...base.tags, fee: 'no' }),
        theirs: node(12, { ...base.tags, wheelchair: 'limited', changing_table: 'no' }),
      },
      {
        result: {
          version: 12,
          tags: { amenity: 'toilets', fee: 'no', wheelchair: 'limited', changing_table: 'no' },
        },
        notes: ['server_tags'],
      },
    ],
    [
      'the same key to the same value on both sides: no question',
      {
        base,
        mine: node(10, { ...base.tags, fee: 'no' }),
        theirs: node(12, { ...base.tags, fee: 'no' }),
      },
      { result: { tags: { ...base.tags, fee: 'no' } }, same: true },
    ],
    [
      'the same key to different values: a question',
      {
        base,
        mine: node(10, { ...base.tags, wheelchair: 'limited' }),
        theirs: node(12, { ...base.tags, wheelchair: 'no' }),
      },
      { conflicts: ['n1:tag:wheelchair'], open: true },
    ],
    [
      'mine removed a key theirs changed: a question',
      {
        base,
        mine: node(10, { amenity: 'toilets', wheelchair: 'yes' }),
        theirs: node(12, { ...base.tags, fee: 'maybe' }),
      },
      { conflicts: ['n1:tag:fee'], open: true },
    ],
    [
      'both removed the same key: removed',
      {
        base,
        mine: node(10, { amenity: 'toilets', wheelchair: 'yes' }),
        theirs: node(12, { amenity: 'toilets', wheelchair: 'yes' }),
      },
      { result: { tags: { amenity: 'toilets', wheelchair: 'yes' } }, same: true },
    ],
    [
      'without a base every key that differs is a question',
      {
        mine: node(10, { amenity: 'toilets', fee: 'no' }),
        theirs: node(12, { amenity: 'toilets', fee: 'yes', changing_table: 'no' }),
      },
      { conflicts: ['n1:tag:fee', 'n1:tag:changing_table'], open: true },
    ],
  ]
  for (const [name, input, expected] of cases) test(name, () => check(merge(input), expected))

  test('a tag question keeps the three values, and each choice is written', () => {
    const input = {
      base,
      mine: node(10, { ...base.tags, wheelchair: 'limited' }),
      theirs: node(12, { ...base.tags, wheelchair: 'no' }),
    }
    expect(merge(input).conflicts).toEqual([
      {
        id: 'n1:tag:wheelchair',
        kind: 'tag',
        key: 'wheelchair',
        base: 'yes',
        mine: 'limited',
        theirs: 'no',
      },
    ])
    check(merge(input, { 'n1:tag:wheelchair': 'mine' }), {
      conflicts: ['n1:tag:wheelchair'],
      result: { version: 12, tags: { wheelchair: 'limited' } },
      same: false,
    })
    check(merge(input, { 'n1:tag:wheelchair': 'theirs' }), {
      conflicts: ['n1:tag:wheelchair'],
      result: { tags: { wheelchair: 'no' } },
      same: true,
    })
  })
})

describe('a node position', () => {
  const base = node(10, { amenity: 'bench' })
  const moved = (metres: number, version = 10) => ({
    ...base,
    version,
    lat: base.lat + north(metres),
  })
  const cases: [string, Omit<MergeInput, 'key'>, Expect][] = [
    [
      'only theirs moved it: theirs, with a note',
      { base, mine: base, theirs: moved(10, 11) },
      { result: { lat: moved(10).lat }, same: true, notes: ['server_moved'] },
    ],
    [
      'only mine moved it: mine',
      { base, mine: moved(10), theirs: { ...base, version: 11 } },
      { result: { lat: moved(10).lat, version: 11 }, same: false },
    ],
    [
      'both moved it to the same place: no question',
      { base, mine: moved(4), theirs: moved(4, 11) },
      { result: { lat: moved(4).lat }, same: true },
    ],
    [
      `both moved it, less than ${CLOSE_METRES} m apart: mine, with a note`,
      { base, mine: moved(3.5), theirs: moved(2, 11) },
      { result: { lat: moved(3.5).lat }, notes: ['moved_close'] },
    ],
    [
      'both moved it further apart: a question',
      { base, mine: moved(-5), theirs: moved(2, 11) },
      { conflicts: ['n1:position'], open: true },
    ],
  ]
  for (const [name, input, expected] of cases) test(name, () => check(merge(input), expected))

  test('the position question says how far apart, and theirs is taken when chosen', () => {
    const input = { base, mine: moved(-5), theirs: moved(2, 11) }
    expect(merge(input).conflicts).toEqual([{ id: 'n1:position', kind: 'position', metres: 7 }])
    check(merge(input, { 'n1:position': 'theirs' }), {
      conflicts: ['n1:position'],
      result: { lat: moved(2).lat },
    })
  })

  test('metres between two positions', () => {
    expect(Math.round(metresBetween({ lat: 52, lon: 13 }, { lat: 52 + north(100), lon: 13 }))).toBe(
      100,
    )
  })
})

describe("a way's nodes", () => {
  const base = way(5, [1, 2, 3, 4, 5])
  const cases: [string, Omit<MergeInput, 'key'>, Expect][] = [
    [
      'only theirs changed them: theirs',
      { base, mine: base, theirs: way(6, [1, 2, 3, 5]) },
      { result: { nodes: [1, 2, 3, 5] }, same: true, notes: ['server_nodes'] },
    ],
    [
      'only mine changed them: mine',
      { base, mine: way(5, [1, 2, 9, 3, 4, 5]), theirs: way(6, base.nodes, { highway: 'track' }) },
      { result: { nodes: [1, 2, 9, 3, 4, 5], tags: { highway: 'track' }, version: 6 } },
    ],
    [
      'both, in different places: merged by diff3',
      { base, mine: way(5, [1, 2, 9, 3, 4, 5]), theirs: way(6, [1, 2, 3, 4, 8, 5]) },
      { result: { nodes: [1, 2, 9, 3, 4, 8, 5], version: 6 }, notes: ['nodes_merged'] },
    ],
    [
      'both, in the same place: a question',
      { base: way(5, [1, 2, 3]), mine: way(5, [1, 7, 3]), theirs: way(6, [1, 8, 3]) },
      { conflicts: ['w2:nodes'], open: true },
    ],
  ]
  for (const [name, input, expected] of cases) test(name, () => check(merge(input), expected))
})

describe("a relation's members", () => {
  const base = relation(1, [1, 2])
  const cases: [string, Omit<MergeInput, 'key'>, Expect][] = [
    [
      'only theirs changed them: theirs, and my tag stays',
      {
        base,
        mine: relation(1, [1, 2], { type: 'route', ref: '7' }),
        theirs: relation(2, [1, 2, 3]),
      },
      {
        result: { tags: { type: 'route', ref: '7' }, members: relation(2, [1, 2, 3]).members },
        notes: ['server_members'],
      },
    ],
    [
      'only mine changed them: mine',
      { base, mine: relation(1, [2, 1]), theirs: relation(2, [1, 2], { type: 'route', ref: '9' }) },
      { result: { members: relation(1, [2, 1]).members, tags: { ref: '9' } } },
    ],
    [
      // order carries meaning in a route: a reorder and an insertion are not merged
      'both changed them differently: a question',
      { base, mine: relation(1, [2, 1]), theirs: relation(2, [1, 2, 3]) },
      { conflicts: ['r3:members'], open: true },
    ],
    [
      'both changed them the same: no question',
      { base, mine: relation(1, [1, 2, 3]), theirs: relation(2, [1, 2, 3]) },
      { result: { members: relation(2, [1, 2, 3]).members }, same: true },
    ],
  ]
  for (const [name, input, expected] of cases) test(name, () => check(merge(input), expected))
})

describe('existence: deleted on one side', () => {
  const base = node(4, { amenity: 'bench' })
  const edited = node(4, { amenity: 'bench', backrest: 'yes' })
  const cases: [string, Omit<MergeInput, 'key'>, Expect][] = [
    [
      'deleted on the server, unchanged here: the deletion is taken',
      { base, mine: base, theirs: gone(5) },
      { result: 'deleted', same: true, notes: ['deleted_on_server'] },
    ],
    [
      'deleted on the server, edited here: a question',
      { base, mine: edited, theirs: gone(5) },
      { conflicts: ['n1:existence'], open: true },
    ],
    [
      'deleted here, unchanged there (only the version went up): deleted',
      { base, mine: gone(), theirs: { ...base, version: 5 } },
      { result: 'deleted', same: false },
    ],
    [
      'deleted here, edited there: a question',
      { base, mine: gone(), theirs: { ...edited, version: 5 } },
      { conflicts: ['n1:existence'], open: true },
    ],
    [
      'deleted on both sides: nothing left to do',
      { base, mine: gone(), theirs: gone(5) },
      { result: 'deleted', same: true, notes: ['already_deleted'] },
    ],
    [
      'deleted on the server, without a base: a question',
      { mine: base, theirs: gone(5) },
      { conflicts: ['n1:existence'], open: true },
    ],
  ]
  for (const [name, input, expected] of cases) test(name, () => check(merge(input), expected))

  test('the existence question says what each side did, and each choice is written', () => {
    const serverDeleted = { base, mine: edited, theirs: gone(5) }
    expect(merge(serverDeleted).conflicts).toEqual([
      { id: 'n1:existence', kind: 'existence', mine: 'edited', theirs: 'deleted' },
    ])
    // keeping mine brings it back with the server's version: the API accepts that as an undelete
    check(merge(serverDeleted, { 'n1:existence': 'mine' }), {
      conflicts: ['n1:existence'],
      result: { tags: edited.tags, version: 5 },
      same: false,
    })
    check(merge(serverDeleted, { 'n1:existence': 'theirs' }), {
      conflicts: ['n1:existence'],
      result: 'deleted',
      same: true,
    })
    const hereDeleted = { base, mine: gone(), theirs: { ...edited, version: 5 } }
    expect(merge(hereDeleted).conflicts).toEqual([
      { id: 'n1:existence', kind: 'existence', mine: 'deleted', theirs: 'edited' },
    ])
    check(merge(hereDeleted, { 'n1:existence': 'mine' }), {
      conflicts: ['n1:existence'],
      result: 'deleted',
      same: false,
    })
    check(merge(hereDeleted, { 'n1:existence': 'theirs' }), {
      conflicts: ['n1:existence'],
      result: { tags: edited.tags, version: 5 },
      same: true,
    })
  })

  test('a deletion kept here carries the server version, so the upload deletes the right one', () => {
    const merged = merge({ base, mine: gone(), theirs: { ...base, version: 5 } })
    expect(merged.version).toBe(5)
  })
})

describe('only the version went up', () => {
  test('nothing changed on the server: mine with the new version, no question, no note', () => {
    const base = node(4, { amenity: 'bench' })
    const mine = node(4, { amenity: 'bench', backrest: 'no' })
    check(merge({ base, mine, theirs: { ...base, version: 7 } }), {
      result: { tags: mine.tags, version: 7 },
      same: false,
      notes: [],
    })
  })
})

describe('all mine, all theirs', () => {
  const base = node(10, { amenity: 'bench', colour: 'red', material: 'wood' })
  const input = {
    base,
    mine: {
      ...node(10, { amenity: 'bench', colour: 'green', material: 'metal' }),
      lat: 52.4 - north(5),
    },
    theirs: {
      ...node(12, { amenity: 'bench', colour: 'blue', material: 'stone' }),
      lat: 52.4 + north(5),
    },
  }
  const { conflicts } = merge(input)

  test('three questions: two tags and the position', () => {
    expect(conflicts.map((conflict) => conflict.id)).toEqual([
      'n1:tag:colour',
      'n1:tag:material',
      'n1:position',
    ])
  })
  test('all mine', () => {
    const merged = merge(input, chooseAll(conflicts, 'mine'))
    expect(merged.result).toMatchObject({
      version: 12,
      lat: input.mine.lat,
      tags: { colour: 'green', material: 'metal' },
    })
  })
  test('all theirs gives the server version: nothing of mine is left', () => {
    const merged = merge(input, chooseAll(conflicts, 'theirs'))
    expect(merged.same).toBe(true)
    expect(merged.result).toMatchObject({ lat: input.theirs.lat, tags: input.theirs.tags })
  })
  test('a choice made before is kept when the rest is chosen', () => {
    const merged = merge(input, chooseAll(conflicts, 'theirs', { 'n1:tag:colour': 'mine' }))
    expect(merged.result).toMatchObject({ tags: { colour: 'green', material: 'stone' } })
  })
})
