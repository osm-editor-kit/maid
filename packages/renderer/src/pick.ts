// Picks at a screen point: the feature a pointer hits, by iD's layer priority (PRIORITY), and every feature under it.
// Reads the rendered features of the map; pick-order.ts orders the candidates of pickAll.
// Imperative on purpose: a pick uses the engine's own tolerance box and layer priority, and runs on every
// pointer move. react-map-gl's interactiveLayerIds would make the Map query the same layers on each event.
import { isArea } from '@osm-editor-kit/maid-style'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import type { OsmData } from './data'
import type { MaidEngine } from './engine'
import { featureId } from './feature-id'
import { EDIT_SOURCES, SELECT_SOURCES, SOURCES } from './layers'
import { extentOf, orderPicks, PICK_LIMIT, type PickCandidate } from './pick-order'

/** The map, the data and the level mode a pick reads: public members of the engine */
type PickHost = Pick<MaidEngine, 'map' | 'data' | 'isUnpickable' | 'isLockedFeature'>

const PRIORITY: Record<string, number> = {
  // the shape points of the selection are vertices like the others
  [SOURCES.highlight]: 0,
  [SOURCES.vertices]: 0, [EDIT_SOURCES.vertices]: 0, [SELECT_SOURCES.vertices]: 0,
  [SOURCES.points]: 1, [EDIT_SOURCES.points]: 1, [SELECT_SOURCES.points]: 1,
  [SOURCES.lines]: 2, [EDIT_SOURCES.lines]: 2, [SELECT_SOURCES.lines]: 2,
  [SOURCES.areas]: 3, [EDIT_SOURCES.areas]: 3, [SELECT_SOURCES.areas]: 3,
} // prettier-ignore

const priorityOf = (f: MapGeoJSONFeature) => PRIORITY[f.source] ?? 9

/** The feature that comes first in the priority; the first of the query among equals */
function bestOf(features: readonly MapGeoJSONFeature[]) {
  let best: MapGeoJSONFeature | undefined
  for (const f of features) if (!best || priorityOf(f) < priorityOf(best)) best = f
  return best
}

function pickBest(features: MapGeoJSONFeature[]) {
  const best = bestOf(features)
  return (best && featureId(best)) ?? null
}

export function pickFeature(
  engine: PickHost,
  point: { x: number; y: number },
  layerIds: string[],
  tolerance: number,
  skip?: ReadonlySet<string>,
) {
  const { map } = engine
  if (!map) return null
  const features = map.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layerIds },
  )
  // a feature on another level than the one being edited, or one a filter makes read-only, is faint and cannot be
  // picked (engine.isUnpickable)
  return pickBest(
    features.filter((f) => {
      const id = featureId(f)
      return id === undefined || (!skip?.has(id) && !engine.isUnpickable(id))
    }),
  )
}

/**
 * The read-only feature at a screen point (engine.isLockedFeature), by the same priority as pickFeature: what a click
 * that hit nothing editable lands on. A read-only feature is not picked, but it answers a click with its bubble.
 */
export function pickLockedFeature(
  engine: PickHost,
  point: { x: number; y: number },
  layerIds: string[],
  tolerance: number,
) {
  const { map } = engine
  if (!map) return null
  const features = map.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layerIds },
  )
  const id = pickBest(
    features.filter((f) => {
      const id = featureId(f)
      return id !== undefined && engine.isLockedFeature(id)
    }),
  )
  return id ? lockedOwner(engine, id) : id
}

/**
 * A locked vertex (a junction, an end, a tagged node of a read-only road) stands for its road: the bubble names the road
 * and its filter, and "edit once" opens the road with its nodes. A vertex alone is never opened (build.ts
 * isVertexFiltered goes by its ways), so "edit once" on the vertex did nothing.
 */
function lockedOwner(engine: PickHost, id: string): string {
  if (id[0] !== 'n') return id
  const ways = engine.data.nodeWays.get(id) ?? []
  return ways.find((way) => engine.isLockedFeature(way)) ?? id
}

/**
 * What a pointer at this pixel lands on, the read-only features included, from one query (it runs on every pointer
 * move): the editable feature `pickFeature` gives, or the read-only one (as `pickLockedFeature`) when it comes first in
 * the priority. Equal priority: the editable one. A read-only road over an editable landuse area is the road.
 */
export function pickWithLockedFeature(
  engine: PickHost,
  point: { x: number; y: number },
  layerIds: string[],
  tolerance: number,
): { id: string | null; locked: string | null } {
  const { map } = engine
  if (!map) return { id: null, locked: null }
  const features = map.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layerIds },
  )
  const editable = bestOf(
    features.filter((f) => {
      const id = featureId(f)
      return id === undefined || !engine.isUnpickable(id)
    }),
  )
  const locked = bestOf(
    features.filter((f) => {
      const id = featureId(f)
      return id !== undefined && engine.isLockedFeature(id)
    }),
  )
  const lockedId = locked && featureId(locked)
  if (lockedId && (!editable || priorityOf(locked) < priorityOf(editable)))
    return { id: null, locked: lockedOwner(engine, lockedId) }
  return { id: (editable && featureId(editable)) ?? null, locked: null }
}

export function pickAllFeatures(
  engine: PickHost,
  point: { x: number; y: number },
  layerIds: string[],
  tolerance: number,
) {
  const { map } = engine
  if (!map) return []
  const features = map.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layerIds },
  )
  const candidates = new Map<string, PickCandidate>()
  for (const f of features) {
    const id = featureId(f)
    if (!id || engine.isUnpickable(id)) continue
    // a feature drawn in more than one layer keeps the highest of its priorities, as pick does
    const priority = PRIORITY[f.source] ?? 9
    const known = candidates.get(id)
    if (known) known.priority = Math.min(known.priority, priority)
    else candidates.set(id, { id, priority, size: sizeOf(engine.data, id) })
  }
  return orderPicks([...candidates.values()], pickBest(features), PICK_LIMIT)
}

/** The size that orders picks: 0 for a node, else the area or the length of a way (pick-order.ts) */
function sizeOf(data: OsmData, id: string) {
  if (id[0] !== 'w') return 0
  const way = data.way(id)
  if (!way) return Number.POSITIVE_INFINITY
  const points: [number, number][] = []
  for (const n of way.nodes) {
    const loc = data.node(n)?.loc
    if (loc) points.push([loc[0], loc[1]])
  }
  const closed = way.nodes.length > 2 && way.nodes[0] === way.nodes[way.nodes.length - 1]
  return extentOf(points, closed && isArea(way.tags, closed))
}
