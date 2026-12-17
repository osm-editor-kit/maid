import { describe, expect, it } from 'bun:test'
import { changeOf, photoUseKeys, photoUseOptions, sourceTagOf } from './use-photo.ts'

describe('photoUseKeys', () => {
  it('offers the Mapillary keys of the field for a Mapillary photo, no Panoramax key', () => {
    const keys = photoUseKeys('mapillary', {})
    expect(keys[0]).toBe('mapillary')
    expect(keys).toContain('source:traffic_sign:mapillary')
    expect(keys).toContain('cycleway:right:mapillary')
    expect(keys.some((key) => key.startsWith('panoramax'))).toBe(false)
  })

  it('adds another tagged key of the provider at the end', () => {
    const keys = photoUseKeys('mapillary', { 'sidewalk:left:mapillary': '1', highway: 'path' })
    expect(keys.at(-1)).toBe('sidewalk:left:mapillary')
  })
})

describe('photoUseOptions', () => {
  it('appends the id to a key that has others, and suggests the default key', () => {
    const options = photoUseOptions({
      photoId: '42',
      provider: 'mapillary',
      tags: { mapillary: '7' },
      activeKey: null,
    })
    const plain = options.find((option) => option.key === 'mapillary')
    expect(plain).toEqual({
      key: 'mapillary',
      present: false,
      value: '7;42',
      others: 1,
      only: false,
      suggested: true,
    })
  })

  it('removes the id from a key that has it already; the last id removes the tag', () => {
    const options = photoUseOptions({
      photoId: '42',
      provider: 'mapillary',
      tags: { mapillary: '42', 'mapillary:forward': '7;42' },
      activeKey: null,
    })
    expect(options.find((option) => option.key === 'mapillary')?.value).toBeUndefined()
    expect(options.find((option) => option.key === 'mapillary:forward')).toMatchObject({
      present: true,
      value: '7',
    })
  })

  it('suggests the field row last focused when it is a key of the provider', () => {
    const options = photoUseOptions({
      photoId: '42',
      provider: 'mapillary',
      tags: {},
      activeKey: 'cycleway:right:mapillary',
    })
    expect(options.filter((option) => option.suggested).map((option) => option.key)).toEqual([
      'cycleway:right:mapillary',
    ])
  })
})

describe('changeOf', () => {
  const change = (key: string, value: string | undefined, replace: boolean) => {
    const option = photoUseOptions({
      photoId: '42',
      provider: 'mapillary',
      tags: { [key]: value },
      activeKey: null,
    }).find((each) => each.key === key)
    if (!option) throw new Error(`no option for ${key}`)
    return changeOf(option, '42', replace)
  }
  const set = (key: string, value: string) => ({ set: { [key]: value } })

  it('a plain click appends, or takes the photo out again', () => {
    expect(change('mapillary', '7', false)).toEqual({ kind: 'add', tags: set('mapillary', '7;42') })
    expect(change('mapillary', '7;42', false)).toEqual({
      kind: 'remove',
      tags: set('mapillary', '7'),
    })
    expect(change('mapillary', '42', false)).toEqual({
      kind: 'remove',
      tags: { remove: ['mapillary'] },
    })
  })

  it('Shift replaces every other photo, on a key of a side or a sign too', () => {
    for (const key of [
      'mapillary',
      'cycleway:right:mapillary',
      'source:traffic_sign:forward:mapillary',
    ]) {
      expect(change(key, '7; 8', true)).toEqual({ kind: 'replace', tags: set(key, '42') })
    }
  })

  it('Shift keeps only the photo where it is one of several', () => {
    expect(change('mapillary', '7;42;8', true)).toEqual({
      kind: 'replace',
      tags: set('mapillary', '42'),
    })
  })

  it('Shift on a key without a value adds the photo, as a plain click', () => {
    expect(change('mapillary', undefined, true)).toEqual(change('mapillary', undefined, false))
    expect(change('mapillary', undefined, true)).toEqual({
      kind: 'add',
      tags: set('mapillary', '42'),
    })
  })

  it('Shift changes nothing where the photo is the only one already', () => {
    expect(change('mapillary', '42', true)).toBeNull()
  })
})

describe('sourceTagOf', () => {
  it('names the tag a source key is evidence for', () => {
    expect(sourceTagOf('source:traffic_sign:mapillary')).toBe('traffic_sign')
    expect(sourceTagOf('source:cycleway:right:traffic_sign:mapillary')).toBe(
      'cycleway:right:traffic_sign',
    )
    expect(sourceTagOf('mapillary:forward')).toBeNull()
  })
})
