/**
 * The lines of the zone roles: one GeoJSON line per segment with a role (network.ts), for the layers of layers.ts.
 * Pure.
 */
import type { Feature, FeatureCollection, LineString } from 'geojson'
import type { Analysis, GraphLike, ZoneRole } from './network.ts'

export type ZoneLineProperties = { role: ZoneRole; wayId: string }

/** The lines of every segment that has a role; a segment whose nodes are not all loaded keeps the ones that are */
export function zoneCollection(analysis: Analysis, graph: GraphLike): FeatureCollection {
  const features: Feature<LineString, ZoneLineProperties>[] = []
  for (const segment of analysis.segments) {
    if (segment.role === undefined) continue
    const coordinates: [number, number][] = []
    for (const id of segment.nodes) {
      const loc = graph.hasEntity(id)?.loc
      if (loc) coordinates.push([loc[0], loc[1]])
    }
    if (coordinates.length < 2) continue
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { role: segment.role, wayId: segment.wayId },
    })
  }
  return { type: 'FeatureCollection', features }
}
