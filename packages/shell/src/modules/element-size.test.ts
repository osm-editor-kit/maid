import { describe, expect, test } from 'bun:test'
import { Graph, ModelContext, OsmNode, OsmRelation, OsmWay } from '@osm-editor-kit/maid-model'
import { computeElementSize, formatArea, formatLength } from './element-size'

const context = new ModelContext()

// 0.001° of latitude is ~111.2 m; at 0° of longitude 0.001° is the same, so squares are easy to check
function graphOf(
  ways: Record<string, { tags?: Record<string, string>; ring: [number, number][] }>,
) {
  const entities: (OsmNode | OsmWay)[] = []
  for (const [id, { tags, ring }] of Object.entries(ways)) {
    // a ring ends on its first point: the same node
    const closed =
      ring.length > 3 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1]
    const own = closed ? ring.slice(0, -1) : ring
    const nodes = own.map(([lon, lat], i) => {
      const nid = `n${id}_${i}`
      entities.push(new OsmNode(context, { id: nid, loc: [lon, lat] }))
      return nid
    })
    if (closed) nodes.push(nodes[0]!)
    entities.push(new OsmWay(context, { id: `w${id}`, nodes, tags: tags ?? {} }))
  }
  return new Graph(context, entities)
}

const square = (x: number, y: number, d: number): [number, number][] => [
  [x, y],
  [x + d, y],
  [x + d, y + d],
  [x, y + d],
  [x, y],
]

describe('computeElementSize', () => {
  test('a line gives its length', () => {
    const graph = graphOf({
      1: {
        tags: { highway: 'path' },
        ring: [
          [0, 0],
          [0, 0.001],
          [0, 0.002],
        ],
      },
    })
    const size = computeElementSize(graph, graph.hasEntity('w1')!)
    expect(size && 'length' in size && size.length).toBeCloseTo(222.4, 0)
  })

  test('a closed area gives area and perimeter', () => {
    const graph = graphOf({ 1: { tags: { building: 'yes' }, ring: square(0, 0, 0.001) } })
    const size = computeElementSize(graph, graph.hasEntity('w1')!)
    expect(size && 'area' in size && size.area).toBeCloseTo(111.195 ** 2, -2)
    expect(size && 'area' in size && size.perimeter).toBeCloseTo(4 * 111.195, 0)
  })

  test('a closed way that is no area (a roundabout) gives a length', () => {
    const graph = graphOf({ 1: { tags: { highway: 'residential' }, ring: square(0, 0, 0.001) } })
    expect(computeElementSize(graph, graph.hasEntity('w1')!)).toHaveProperty('length')
  })

  test('a multipolygon gives the outer area minus the holes', () => {
    const graph = graphOf({
      1: { ring: square(0, 0, 0.002) },
      2: { ring: square(0.0005, 0.0005, 0.001) },
    })
    const relation = new OsmRelation(context, {
      id: 'r1',
      tags: { type: 'multipolygon', landuse: 'forest' },
      members: [
        { type: 'way', id: 'w1', role: 'outer' },
        { type: 'way', id: 'w2', role: 'inner' },
      ],
    })
    const size = computeElementSize(new Graph(graph).replace(relation), relation)
    expect(size && 'area' in size && size.area).toBeCloseTo(3 * 111.195 ** 2, -2)
  })

  test('a multipolygon with a member that is not loaded gives nothing', () => {
    const graph = graphOf({ 1: { ring: square(0, 0, 0.002) } })
    const relation = new OsmRelation(context, {
      id: 'r1',
      tags: { type: 'multipolygon' },
      members: [
        { type: 'way', id: 'w1', role: 'outer' },
        { type: 'way', id: 'w9', role: 'outer' },
      ],
    })
    expect(computeElementSize(new Graph(graph).replace(relation), relation)).toBeUndefined()
  })

  test('a node gives nothing', () => {
    const graph = graphOf({ 1: { ring: square(0, 0, 0.001) } })
    expect(computeElementSize(graph, graph.hasEntity('n1_0')!)).toBeUndefined()
  })
})

describe('formatting', () => {
  test('length: metres, then kilometres', () => {
    expect(formatLength(245.4, 'en')).toBe('245 m')
    expect(formatLength(4.26, 'en')).toBe('4.3 m')
    expect(formatLength(1234, 'en')).toBe('1.23 km')
    expect(formatLength(1234, 'de')).toBe('1,23 km')
    expect(formatLength(45_600, 'en')).toBe('45.6 km')
  })

  test('area: square metres, hectares, square kilometres', () => {
    expect(formatArea(845, 'en')).toBe('845 m²')
    expect(formatArea(12_500, 'en')).toBe('1.25 ha')
    expect(formatArea(12_500, 'de')).toBe('1,25 ha')
    expect(formatArea(3_400_000, 'fr')).toBe('3,4 km²')
  })
})
