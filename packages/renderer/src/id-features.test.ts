// Adopted from iD test/spec/renderer/features.js (ISC, © iD contributors), at commit 0194f3926.
import { describe, expect, it } from 'bun:test'
import { createFilterSet, defaultFilters } from '@osm-editor-kit/maid-filters'
import { EditHistory, ModelContext } from '@osm-editor-kit/maid-model'
import { FeatureBuilder } from './build'
import { OsmData } from './data'

describe('iD.rendererFeatures (hiding in the feature builder)', () => {
  it('hides child vertices on a hidden way', () => {
    const context = new ModelContext()
    const data = new OsmData(context, new EditHistory(context))
    const builder = new FeatureBuilder(data)
    builder.filters = createFilterSet(defaultFilters, 'paths:hidden')
    const batch = builder.build(
      data.merge([
        { type: 'node', id: 1, lat: 0, lon: 0 },
        { type: 'node', id: 2, lat: 1, lon: 1 },
        { type: 'way', id: 1, nodes: [1, 2], tags: { highway: 'path' } },
      ]),
    )
    // the way is hidden, so neither its line nor its end vertices are drawn
    expect(batch.lines).toHaveLength(0)
    expect(batch.vertices).toHaveLength(0)
  })

  /** A way with only `note` and `source` (as w269631786 in Berlin) in a postal code and an administrative boundary */
  function boundaryWay(param: string) {
    const context = new ModelContext()
    const data = new OsmData(context, new EditHistory(context))
    const builder = new FeatureBuilder(data)
    builder.filters = createFilterSet(defaultFilters, param)
    const member = { type: 'way' as const, ref: 1, role: 'outer' }
    const batch = builder.build(
      data.merge([
        { type: 'node', id: 1, lat: 0, lon: 0 },
        { type: 'node', id: 2, lat: 1, lon: 1 },
        { type: 'node', id: 3, lat: 2, lon: 0 },
        {
          type: 'way',
          id: 1,
          nodes: [1, 2, 3],
          tags: { note: 'part of a bigger boundary', source: 'survey' },
        },
        // a road ends on the boundary's middle node, so that node is a junction and drawn while the road is
        { type: 'node', id: 4, lat: 1, lon: 2 },
        { type: 'way', id: 2, nodes: [2, 4], tags: { highway: 'residential' } },
        {
          type: 'relation',
          id: 1,
          members: [member],
          tags: { type: 'boundary', boundary: 'postal_code' },
        },
        {
          type: 'relation',
          id: 2,
          members: [member],
          tags: { type: 'boundary', boundary: 'administrative' },
        },
      ]),
    )
    return { builder, batch }
  }

  // iD getMatches: a way of boundary relations only goes with the relations (#5601)
  it('hides the untagged ways of boundary relations and their nodes', () => {
    const { builder, batch } = boundaryWay('')
    expect(batch.lines.map((f) => f.id)).toEqual(['w2'])
    // its ends are not drawn; the node it shares with the road goes with the road
    expect(
      batch.vertices.map((f) => f.id).toSorted((a, b) => String(a).localeCompare(String(b))),
    ).toEqual(['n2', 'n4'])
    expect(builder.hidden.boundaries).toBe(1)
  })

  it('draws them read-only and locked when boundaries are read-only, the shared node stays pickable', () => {
    const { builder, batch } = boundaryWay('boundaries:readonly')
    expect(
      batch.lines.map((f) => f.id).toSorted((a, b) => String(a).localeCompare(String(b))),
    ).toEqual(['w1', 'w2'])
    expect(builder.isLocked('w1')).toBe(true)
    expect(builder.isLocked('n1')).toBe(true)
    expect(builder.isLocked('n2')).toBe(false)
    expect(builder.isReadOnly('n2')).toBe(true)
  })

  it('draws them editable when boundaries are editable', () => {
    const { builder, batch } = boundaryWay('boundaries:editable')
    expect(
      batch.lines.map((f) => f.id).toSorted((a, b) => String(a).localeCompare(String(b))),
    ).toEqual(['w1', 'w2'])
    expect(builder.isReadOnly('w1')).toBe(false)
  })

  // the builder used to hide every way with boundary=* whatever the filter said
  it('draws a tagged boundary way when boundaries are editable', () => {
    const context = new ModelContext()
    const data = new OsmData(context, new EditHistory(context))
    const builder = new FeatureBuilder(data)
    builder.filters = createFilterSet(defaultFilters, 'boundaries:editable')
    const batch = builder.build(
      data.merge([
        { type: 'node', id: 1, lat: 0, lon: 0 },
        { type: 'node', id: 2, lat: 1, lon: 1 },
        { type: 'way', id: 1, nodes: [1, 2], tags: { boundary: 'administrative' } },
      ]),
    )
    expect(batch.lines.map((f) => f.id)).toEqual(['w1'])
  })
})
