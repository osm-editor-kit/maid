import {
  OsmNode,
  OsmRelation,
  OsmWay,
  type Graph,
  type OsmEntity,
} from '@osm-editor-kit/maid-model'
import { pathLengthMetres, ringAreaMetres } from '@osm-editor-kit/maid-renderer'
import { isArea } from '@osm-editor-kit/maid-style'

type LonLat = [number, number]

/**
 * How big an element is on the ground, from its current geometry (unsaved edits included): a line's length, an
 * area's size. A way that is an area (closed, tags say so) gives its area and its perimeter; a way that is not
 * (a roundabout, a road) its length; a multipolygon its area, the holes cut out (none while a member is not loaded). Nodes and other relations give
 * nothing. The measure is the measuring tape's (renderer measure.ts): great-circle legs, one sphere.
 */
export type ElementSize = { length: number } | { area: number; perimeter?: number }

function locsOf(graph: Graph, way: OsmWay) {
  const points: LonLat[] = []
  for (const id of way.nodes) {
    const node = graph.hasEntity(id)
    if (node instanceof OsmNode && node.loc) points.push([node.loc[0], node.loc[1]])
  }
  return points
}

/** Computes the size without any cache; see `elementSize` */
export function computeElementSize(graph: Graph, entity: OsmEntity): ElementSize | undefined {
  if (entity instanceof OsmWay) {
    const points = locsOf(graph, entity)
    if (points.length < 2) return undefined
    // the map's own area test (the one that decides how the way is drawn), so the list agrees with the picture
    if (entity.isClosed() && isArea(entity.tags, true) && points.length > 3)
      return { area: ringAreaMetres(points), perimeter: pathLengthMetres(points) }
    return { length: pathLengthMetres(points) }
  }
  if (entity instanceof OsmRelation && entity.isMultipolygon()) {
    // a member or a node that is not loaded would give a smaller area than the real one: better none than a wrong one
    for (const member of entity.members) {
      if (member.type !== 'way') continue
      const way = graph.hasEntity(member.id)
      if (!(way instanceof OsmWay)) return undefined
      for (const id of way.nodes) if (!graph.hasEntity(id)) return undefined
    }
    let area = 0
    for (const [outer, ...holes] of entity.multipolygon(graph)) {
      if (!outer) continue
      area += ringAreaMetres(outer as LonLat[])
      for (const hole of holes) area -= ringAreaMetres(hole as LonLat[])
    }
    return area > 0 ? { area } : undefined
  }
  return undefined
}

const memo = new WeakMap<Graph, Map<string, ElementSize | undefined>>()

/**
 * The size of an element in the graph, kept per graph version: the inspector asks twice per draw (heading and list),
 * and a large multipolygon is joined and measured once per edit, not once per draw.
 */
export function elementSize(graph: Graph, entity: OsmEntity) {
  let byId = memo.get(graph)
  if (!byId) memo.set(graph, (byId = new Map()))
  if (byId.has(entity.id)) return byId.get(entity.id)
  const size = computeElementSize(graph, entity)
  byId.set(entity.id, size)
  return size
}

const NBSP = ' '

function number(locale: string, value: number, decimals: number) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: decimals }).format(value)
}

/** A length: metres (one decimal below 10 m), kilometres from 1 km on (two decimals below 10 km, else one) */
export function formatLength(metres: number, locale: string) {
  if (metres < 1000) return `${number(locale, metres, metres < 10 ? 1 : 0)}${NBSP}m`
  const km = metres / 1000
  return `${number(locale, km, km < 10 ? 2 : km < 100 ? 1 : 0)}${NBSP}km`
}

/** An area: square metres below 1 ha, hectares below 1 km², then square kilometres */
export function formatArea(squareMetres: number, locale: string) {
  if (squareMetres < 10_000)
    return `${number(locale, squareMetres, squareMetres < 10 ? 1 : 0)}${NBSP}m²`
  if (squareMetres < 1_000_000) {
    const ha = squareMetres / 10_000
    return `${number(locale, ha, ha < 10 ? 2 : ha < 100 ? 1 : 0)}${NBSP}ha`
  }
  const km2 = squareMetres / 1_000_000
  return `${number(locale, km2, km2 < 10 ? 2 : km2 < 100 ? 1 : 0)}${NBSP}km²`
}
