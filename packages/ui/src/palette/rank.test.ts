import { describe, expect, it } from 'bun:test'
import { fold, matchRank, paletteGroups } from './rank.ts'
import type { PaletteEntry } from './types.ts'

const entry = (id: string, label: string, more: Partial<PaletteEntry> = {}): PaletteEntry => ({
  id,
  label,
  group: { id: 'a', label: 'A' },
  run: () => {},
  ...more,
})
const ids = (groups: ReturnType<typeof paletteGroups>) =>
  groups.map((group) => [group.id, ...group.entries.map((each) => each.id)])

describe('matchRank', () => {
  it('orders the whole label, prefix, word start, words in any order, inside, keyword', () => {
    const ranks = ['draw a line', 'draw', 'line', 'line dr', 'raw a', 'polyline', 'olyl'].map(
      (text) => matchRank({ label: 'Draw a line', keywords: ['polyline'] }, text),
    )
    expect(ranks).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
  it('reads accents and ß as their plain letters', () => {
    expect(fold('Fläche Straße')).toBe('flache strasse')
    expect(matchRank({ label: 'Fläche' }, fold('flache'))).toBe(0)
  })
  it('finds nothing for other text, nor for signs alone', () => {
    expect(matchRank({ label: 'Draw' }, 'xyz')).toBeUndefined()
    expect(matchRank({ label: 'Draw' }, '!')).toBeUndefined()
  })
  it('mixes a word of the label with a keyword', () => {
    expect(matchRank({ label: 'Gebäude: ausblenden', keywords: ['hide'] }, 'gebaude hide')).toBe(5)
  })
  it('adds the weight', () => {
    expect(matchRank({ label: 'Draw', weight: 3 }, 'dr')).toBe(4)
  })
})

describe('paletteGroups, no text', () => {
  const entries = [
    entry('cannot', 'Cannot', { reason: 'why' }),
    entry('can', 'Can'),
    entry('long', 'Long', { searchOnly: true }),
    entry('other', 'Other', { group: { id: 'b', label: 'B' } }),
  ]
  it('lists the groups, what can run first, without the search-only ones', () => {
    expect(ids(paletteGroups(entries, ' '))).toEqual([
      ['a', 'can', 'cannot'],
      ['b', 'other'],
    ])
  })
  it('puts the recent ones that can run first, each once, search-only ones too', () => {
    expect(
      ids(paletteGroups(entries, '', { recents: ['long', 'cannot', 'gone', 'other'] })),
    ).toEqual([
      ['recent', 'long', 'other'],
      ['a', 'can', 'cannot'],
    ])
  })
  it('lists everything inside a scope, without recents', () => {
    expect(ids(paletteGroups(entries, '', { all: true, recents: ['can'] }))).toEqual([
      ['a', 'can', 'long', 'cannot'],
      ['b', 'other'],
    ])
  })
})

describe('paletteGroups, with a text', () => {
  it('puts the group with the best match first', () => {
    const entries = [
      entry('inside', 'Redraw'),
      entry('prefix', 'Draw', { group: { id: 'b', label: 'B' } }),
    ]
    expect(ids(paletteGroups(entries, 'draw'))).toEqual([
      ['b', 'prefix'],
      ['a', 'inside'],
    ])
  })
  it('lists what cannot run after everything that can', () => {
    const entries = [entry('no', 'Draw', { reason: 'why' }), entry('yes', 'Redraw')]
    expect(ids(paletteGroups(entries, 'draw'))).toEqual([['a', 'yes', 'no']])
  })
  it('takes the recent one first among equal matches, and cuts each group', () => {
    const entries = [entry('1', 'Zoom in'), entry('2', 'Zoom out'), entry('3', 'Zoom to')]
    expect(ids(paletteGroups(entries, 'zoom', { recents: ['2'], perGroup: 2 }))).toEqual([
      ['a', '2', '1'],
    ])
  })
})
