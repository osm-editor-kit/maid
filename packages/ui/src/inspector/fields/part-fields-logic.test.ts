import { describe, expect, test } from 'bun:test'
import type { Field } from '@osm-editor-kit/maid-presets'
import { isPartOf, partsOfFields } from './part-fields-logic.ts'

/** A field with the id, key and type given; the other properties do not matter here. */
function field(id: string, key: string | undefined, type = 'number'): Field {
  return { id, type, key, label: id, options: [] } as unknown as Field
}

describe('part fields', () => {
  const width = field('width', 'width')
  const cycleway = field('bike_cycleway_width', 'cycleway:width')
  const footway = field('bike_footway_width', 'footway:width')

  test('the widths of the parts of a path are parts of its width', () => {
    expect(isPartOf(width, cycleway)).toBe(true)
    expect(isPartOf(width, footway)).toBe(true)
    expect(isPartOf(cycleway, width)).toBe(false)
    expect(isPartOf(width, width)).toBe(false)
  })

  test('only the listed parts: a key that ends like another field is no part of it', () => {
    expect(isPartOf(width, field('effective', 'width:effective'))).toBe(false)
    expect(isPartOf(width, field('door', 'door:width'))).toBe(false)
    expect(isPartOf(field('direction', 'direction'), field('camera', 'camera:direction'))).toBe(
      false,
    )
  })

  test('the parts go under their whole, in list order; without the whole they stay alone', () => {
    const parts = partsOfFields([field('name', 'name', 'text'), width, cycleway, footway])
    expect(parts.get('width')?.map((part) => part.id)).toEqual([
      'bike_cycleway_width',
      'bike_footway_width',
    ])
    expect(partsOfFields([cycleway, footway]).size).toBe(0)
  })
})
