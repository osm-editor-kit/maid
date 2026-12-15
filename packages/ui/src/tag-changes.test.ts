import { describe, expect, it } from 'bun:test'
import { fieldChangeOf, tagChangesOf, tagChangeText } from './tag-changes.ts'

describe('tagChangesOf', () => {
  it('one feature: added, changed and removed, without the tags that are as they were', () => {
    const changes = tagChangesOf(
      [{ highway: 'residential', maxspeed: '50', surface: 'asphalt' }],
      [{ highway: 'residential', maxspeed: '30', name: 'New' }],
    )
    expect(Object.fromEntries(changes)).toEqual({
      maxspeed: { kind: 'changed', before: ['50'] },
      name: { kind: 'added', before: [] },
      surface: { kind: 'removed', before: ['asphalt'] },
    })
  })

  it('a new feature: every tag is added', () => {
    expect([...tagChangesOf([{}], [{ highway: 'path' }])]).toEqual([
      ['highway', { kind: 'added', before: [] }],
    ])
  })

  it('a tag changed and changed back is no change', () => {
    expect(tagChangesOf([{ name: 'A' }], [{ name: 'A' }]).size).toBe(0)
  })

  it('several features: the distinct values before; removed from only one of them is a change', () => {
    const changes = tagChangesOf(
      [
        { maxspeed: '50', lit: 'yes', surface: 'asphalt' },
        { maxspeed: '70', lit: 'yes', surface: 'asphalt' },
        { maxspeed: '50', surface: 'asphalt' },
      ],
      [{ maxspeed: '30', lit: 'yes' }, { maxspeed: '30' }, { maxspeed: '30' }],
    )
    expect(changes.get('maxspeed')).toEqual({ kind: 'changed', before: ['50', '70'] })
    expect(changes.get('lit')).toEqual({ kind: 'changed', before: ['yes'] })
    expect(changes.get('surface')).toEqual({ kind: 'removed', before: ['asphalt'] })
  })

  it('several features: a tag added to the one that lacked it is a change, with no value before', () => {
    const change = tagChangesOf([{ lit: 'yes' }, {}], [{ lit: 'yes' }, { lit: 'yes' }]).get('lit')!
    expect(change).toEqual({ kind: 'changed', before: [] })
    expect(tagChangeText(change)).toBe('Changed')
  })
})

describe('tagChangeText', () => {
  it('names the value before', () => {
    expect(tagChangeText({ kind: 'added', before: [] })).toBe('Added')
    expect(tagChangeText({ kind: 'changed', before: ['50'] })).toBe('Changed, before: 50')
    expect(tagChangeText({ kind: 'removed', before: ['50', '70'] })).toBe('Removed, before: 50, 70')
  })
})

describe('fieldChangeOf', () => {
  const change = (
    field: { key?: string },
    keys: string[],
    before: Record<string, string>,
    after: Record<string, string>,
  ) => fieldChangeOf(field, keys, tagChangesOf([before], [after]), [after])

  it('a field with one key: the kind and the text of its tag; no hint for a change elsewhere', () => {
    const maxspeed = { key: 'maxspeed' }
    expect(change(maxspeed, ['maxspeed'], { maxspeed: '50' }, { maxspeed: '30' })).toEqual({
      kind: 'changed',
      text: 'Changed, before: 50',
    })
    expect(change(maxspeed, ['maxspeed'], { maxspeed: '50' }, {})?.kind).toBe('removed')
    expect(change(maxspeed, ['maxspeed'], {}, { maxspeed: '30' })?.kind).toBe('added')
    expect(change(maxspeed, ['maxspeed'], { name: 'A' }, { name: 'B' })).toBeUndefined()
  })

  it('a field over several keys: a line per changed key, and changed when another key was there', () => {
    const keys = ['addr:street', 'addr:housenumber', 'addr:city']
    expect(
      change({}, keys, { 'addr:street': 'A' }, { 'addr:street': 'A', 'addr:housenumber': '1' }),
    ).toEqual({ kind: 'changed', text: 'addr:housenumber: Added' })
    expect(change({}, keys, {}, { 'addr:street': 'A', 'addr:housenumber': '1' })).toEqual({
      kind: 'added',
      text: 'addr:street: Added\naddr:housenumber: Added',
    })
  })
})
