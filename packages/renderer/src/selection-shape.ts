// The shape points of the selected ways, for the highlight source (the engine's refreshShape()).
// Pure over the data and the selection: the caller keeps the result and sends it.
import type { Feature } from 'geojson'
import { areaOutline, nodeOutline, wayOutline, wayVertices } from './build'
import type { OsmData } from './data'

/**
 * The shape points of the selection, in the small highlight source: all nodes of the selected
 * ways and, for a selected vertex, of the ways it belongs to, as iD shows them. They can be
 * picked and dragged like any vertex.
 */
export function selectionShape(data: OsmData, selectedIds: readonly string[]) {
  const ways = new Set<string>()
  for (const id of selectedIds) {
    switch (id.charAt(0)) {
      case 'w':
        ways.add(id)
        break
      case 'n':
        for (const wayId of data.nodeWays.get(id) ?? []) ways.add(wayId)
        break
    }
  }
  const shape = new Map<string, Feature>()
  for (const wayId of ways) {
    for (const vertex of wayVertices(data, wayId)) {
      const id = vertex.properties?.id
      if (typeof id !== 'string') continue
      vertex.properties = { id, state: 'shape' }
      shape.set(id, vertex)
    }
  }
  return {
    nodes: new Set(shape.keys()),
    features: [...shape.values()],
    outlines: outlinesOf(data, selectedIds),
  }
}

/**
 * The hovered feature's outline: the selection's, with `hover` set, so the layers draw it fainter
 * (layers.ts selectionOutlineLayers). None for a selected feature, which has its own. A pin's outline is drawn from the
 * active source, not from here.
 */
export function hoverOutline(
  data: OsmData,
  hoverId: string | null,
  selectedIds: readonly string[],
) {
  if (!hoverId || selectedIds.includes(hoverId)) return []
  return outlinesOf(data, [hoverId]).map((outline): Feature => ({
    ...outline,
    properties: { ...outline.properties, hover: true },
  }))
}

/**
 * The outline of each feature (not of the ways of a selected vertex): a ring around a line, a band outside an area's
 * rings, a ring around a node. Above the lens and module layers, so the selection shows where they draw their own lines
 * beside and over it (layers.ts selectionOutlineLayers).
 */
function outlinesOf(data: OsmData, ids: readonly string[]) {
  const outlines: Feature[] = []
  for (const id of ids) {
    switch (id.charAt(0)) {
      case 'w': {
        const line = wayOutline(data, id)
        if (line) outlines.push(line)
        else outlines.push(...areaOutline(data, id))
        break
      }
      case 'r': {
        // a multipolygon whose rings close: the band outside them. Rings that do not close (members not loaded yet, a
        // broken relation): a ring around each loaded way, so the selection is never unmarked.
        const area = areaOutline(data, id)
        if (area.length > 0) outlines.push(...area)
        else
          for (const member of data.relation(id)?.members ?? []) {
            if (member.type !== 'way') continue
            const line = wayOutline(data, member.id)
            if (line) outlines.push(line)
          }
        break
      }
      case 'n': {
        const node = nodeOutline(data, id)
        if (node) outlines.push(node)
        break
      }
    }
  }
  return outlines
}
