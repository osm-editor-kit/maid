// The shape points of the selection and its outlines on top (layers.ts selectionOutlineLayers)
import { describe, expect, it } from 'bun:test'
import { EditHistory, ModelContext, type OsmJsonElement } from '@osm-editor-kit/maid-model'
import { OsmData } from './data'
import { hoverOutline, selectionShape } from './selection-shape'

function dataOf(elements: OsmJsonElement[]) {
  const context = new ModelContext()
  const data = new OsmData(context, new EditHistory(context))
  data.merge(elements)
  return data
}

// a house of four corners, none tagged
const house = dataOf([
  { type: 'node', id: 1, lat: 0, lon: 0 },
  { type: 'node', id: 2, lat: 0, lon: 0.001 },
  { type: 'node', id: 3, lat: 0.001, lon: 0.001 },
  { type: 'node', id: 4, lat: 0.001, lon: 0 },
  { type: 'way', id: 1, nodes: [1, 2, 3, 4, 1], tags: { building: 'house' } },
])

const props = (features: ReturnType<typeof selectionShape>['features']) =>
  Object.fromEntries(features.map((f) => [f.properties?.id, f.properties]))

describe('selectionShape: the shape points and the outline of nodes and areas', () => {
  it('shows all corners of a house as shape points, and rings the two selected ones as vertices', () => {
    const { features, outlines } = selectionShape(house, ['n1', 'n2'])
    const shape = props(features)
    expect(Object.keys(shape)).toHaveLength(4)
    expect(shape.n1).toEqual({ id: 'n1', state: 'shape' })
    expect(outlines.map((o) => o.properties)).toEqual([
      { state: 'outline-node', kind: 'vertex' },
      { state: 'outline-node', kind: 'vertex' },
    ])
  })

  it('gives a selected house one ring for its band, counter-clockwise, so a positive offset is outside', () => {
    const { outlines } = selectionShape(house, ['w1'])
    expect(outlines).toHaveLength(1)
    expect(outlines[0]!.properties).toEqual({ state: 'outline-area' })
    const ring = (outlines[0]!.geometry as { coordinates: number[][] }).coordinates
    let twiceArea = 0
    for (let i = 0; i < ring.length - 1; i++)
      twiceArea += ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!
    expect(twiceArea).toBeGreaterThan(0)
  })

  it('rings a point as a point, and an address not at all (it has its plaque)', () => {
    const points = dataOf([
      { type: 'node', id: 7, lat: 0, lon: 0, tags: { amenity: 'cafe' } },
      { type: 'node', id: 8, lat: 0, lon: 0.001, tags: { 'addr:housenumber': '5' } },
    ])
    expect(selectionShape(points, ['n7']).outlines.map((o) => o.properties)).toEqual([
      { state: 'outline-node', kind: 'point' },
    ])
    expect(selectionShape(points, ['n8']).outlines).toEqual([])
  })
})

// a street of three nodes
const street = dataOf([
  { type: 'node', id: 1, lat: 0, lon: 0 },
  { type: 'node', id: 2, lat: 0, lon: 0.001 },
  { type: 'node', id: 3, lat: 0, lon: 0.002 },
  { type: 'way', id: 2, nodes: [1, 2, 3], tags: { highway: 'residential' } },
])

describe('selectionShape: the outline of the selected lines', () => {
  it('outlines a selected street along all its nodes, with the width of its casing', () => {
    const { outlines } = selectionShape(street, ['w2'])
    expect(outlines).toHaveLength(1)
    const outline = outlines[0]!
    expect(outline.properties?.state).toBe('outline')
    expect(outline.properties?.cw).toBeGreaterThan(0)
    expect(outline.geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [0.001, 0],
        [0.002, 0],
      ],
    })
  })

  it('outlines a selected vertex as a vertex, not the ways it belongs to', () => {
    expect(selectionShape(street, ['n2']).outlines.map((o) => o.properties)).toEqual([
      { state: 'outline-node', kind: 'vertex' },
    ])
  })
})

describe('hoverOutline: the selection outline of the hovered feature, marked as hover', () => {
  it('has the same shape and place as the selection outline', () => {
    const selected = selectionShape(house, ['w1']).outlines
    const hovered = hoverOutline(house, 'w1', [])
    expect(hovered.map((o) => o.geometry)).toEqual(selected.map((o) => o.geometry))
    expect(hovered.map((o) => o.properties)).toEqual([{ state: 'outline-area', hover: true }])
  })

  it('is empty for nothing hovered and for a selected feature, which has its own', () => {
    expect(hoverOutline(house, null, [])).toEqual([])
    expect(hoverOutline(house, 'w1', ['w1'])).toEqual([])
  })
})

describe('selectionShape: a multipolygon whose rings do not close', () => {
  it('rings each loaded member way, so the selection is never unmarked', () => {
    const open = dataOf([
      { type: 'node', id: 1, lat: 0, lon: 0 },
      { type: 'node', id: 2, lat: 0, lon: 0.001 },
      { type: 'node', id: 3, lat: 0.001, lon: 0.001 },
      { type: 'way', id: 1, nodes: [1, 2, 3] },
      {
        type: 'relation',
        id: 1,
        members: [
          { type: 'way', ref: 1, role: 'outer' },
          { type: 'way', ref: 2, role: 'outer' },
        ],
        tags: { type: 'multipolygon', landuse: 'grass' },
      },
    ])
    expect(selectionShape(open, ['r1']).outlines.map((o) => o.properties?.state)).toEqual([
      'outline',
    ])
  })
})
