import { describe, expect, test } from 'bun:test'
import { placeOfEntity } from './openers-place.ts'

function graphOf(entities: Record<string, object>) {
  return { hasEntity: (id: string) => entities[id] }
}

describe('placeOfEntity', () => {
  test('a node is its location, rounded to six decimals', () => {
    const graph = graphOf({ n1: { loc: [13.437653123, 52.479084987] } })
    expect(placeOfEntity('n1', graph)).toEqual([13.437653, 52.479085])
  })

  test('a way is the middle along its line, on the way', () => {
    // an L: 100 m east, then 300 m north; the middle along it lies on the northern leg, not in the box's middle
    const graph = graphOf({
      a: { loc: [13.4, 52.5] },
      b: { loc: [13.401473, 52.5] },
      c: { loc: [13.401473, 52.502698] },
      w1: { nodes: ['a', 'b', 'c'] },
    })
    const place = placeOfEntity('w1', graph)
    expect(place?.[0]).toBeCloseTo(13.401473, 6)
    expect(place?.[1]).toBeGreaterThan(52.5005)
    expect(place?.[1]).toBeLessThan(52.5015)
  })

  test('a way whose nodes are not loaded has no place', () => {
    expect(placeOfEntity('w1', graphOf({ w1: { nodes: ['a', 'b'] } }))).toBeUndefined()
  })

  test('an unknown entity or a relation has no place', () => {
    expect(placeOfEntity('n9', graphOf({}))).toBeUndefined()
    expect(placeOfEntity('r1', graphOf({ r1: { members: [] } }))).toBeUndefined()
  })
})
