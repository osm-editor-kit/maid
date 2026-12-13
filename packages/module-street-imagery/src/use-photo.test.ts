import { describe, expect, it } from 'bun:test'
import { photoUseKeys, photoUseOptions, sourceTagOf } from './use-photo.ts'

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
    expect(plain).toEqual({ key: 'mapillary', present: false, value: '7;42', suggested: true })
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

describe('sourceTagOf', () => {
  it('names the tag a source key is evidence for', () => {
    expect(sourceTagOf('source:traffic_sign:mapillary')).toBe('traffic_sign')
    expect(sourceTagOf('source:cycleway:right:traffic_sign:mapillary')).toBe(
      'cycleway:right:traffic_sign',
    )
    expect(sourceTagOf('mapillary:forward')).toBeNull()
  })
})
