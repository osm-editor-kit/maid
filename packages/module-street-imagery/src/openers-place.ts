import { lineLengthMeters, pointAlongLine, type LngLat } from '@osm-editor-kit/street-imagery'

/** What the place needs of the graph: an entity by id, with `loc` (a node) or `nodes` (a way) */
type PlaceGraph = { hasEntity: (id: string) => object | undefined }

/** A node's location, if the entity is a node with one */
function locOf(entity: object | undefined): LngLat | undefined {
  if (!entity || !('loc' in entity)) return undefined
  const loc = entity.loc as readonly number[] | undefined
  return loc && loc.length >= 2 ? [loc[0] as number, loc[1] as number] : undefined
}

/**
 * The place the imagery links open: a node's location, the middle of a way along its line (on the way, unlike the
 * middle of its box, which misses a curved or L-shaped way). Six decimals (about 10 cm) keep the links short.
 * Undefined for a relation, or a way whose nodes are not loaded.
 */
export function placeOfEntity(id: string, graph: PlaceGraph): LngLat | undefined {
  const entity = graph.hasEntity(id)
  if (!entity) return undefined
  let place = locOf(entity)
  if (!place && 'nodes' in entity) {
    const line = (entity.nodes as readonly string[])
      .map((nodeId) => locOf(graph.hasEntity(nodeId)))
      .filter((loc): loc is LngLat => loc !== undefined)
    if (line.length === 1) place = line[0]
    else if (line.length > 1) place = pointAlongLine(line, lineLengthMeters(line) / 2)?.point
  }
  if (!place) return undefined
  const round = (value: number) => Math.round(value * 1e6) / 1e6
  return [round(place[0]), round(place[1])]
}
