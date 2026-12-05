/**
 * The role of every road in the zone rules, on the loaded data: what the map colours and what the inspector's hints
 * read. Pure apart from its cache. The rules follow TILDA's `trafficSignZones.sql` (head comment), on the ways Maid has
 * loaded instead of all of Germany:
 *
 * - The road network (signals.ts isRoad: TILDA's road class and public service roads) is cut into segments at every node that two road ways share, as TILDA's
 *   `_trafficSigns_segments`. A segment has the zones of its way.
 * - Gap: a segment of a street people live in or a public service road (isGapStreet) in no calming zone whose both ends touch segments of the
 *   same zone. A sign along the road (`maxspeed:type=sign`) or a `maxspeed` that differs from the zone's speed says it
 *   is not part of the zone: then it is `outside`, as is a would-be gap with `check_date:maxspeed` (a proposal).
 * - Candidate: a segment with an assumed speed (maxspeed only) that touches a segment of a tagged zone of that speed.
 *   TILDA asks for "within 50 m of a zone area"; touching is what the loaded ways can tell without areas.
 * - Assumed: the other segments with an assumed speed.
 */
import {
  isGapStreet,
  isCalmingZone,
  isRoad,
  type SpeedScheme,
  type Tags,
  type ZoneSignals,
  zoneKeys,
  zoneSignals,
} from './signals.ts'

/** What a segment is in the zone rules, the order of the legend */
export type ZoneRole =
  | 'speed'
  | 'bicycle'
  | 'living'
  | 'pedestrian'
  | 'parking'
  | 'gap'
  | 'candidate'
  | 'assumed'
  | 'outside'

export const ROLES: readonly ZoneRole[] = [
  'speed',
  'bicycle',
  'living',
  'pedestrian',
  'parking',
  'gap',
  'candidate',
  'assumed',
  'outside',
]

/** Why a would-be gap is not part of the zone */
export type OutsideReason = 'sign' | 'maxspeed' | 'checked'

export type Segment = {
  wayId: string
  /** The node ids from one junction (or end) to the next */
  nodes: string[]
  /** Undefined: the segment plays no part (a main road, a street without any zone signal) */
  role?: ZoneRole
  /** The zone a gap, an outside segment or a candidate belongs to (`speed:30`) */
  zone?: string
  reason?: OutsideReason
}

/** What the inspector needs of one way */
export type WayResult = {
  signals: ZoneSignals
  keys: string[]
  segments: Segment[]
  /** The connected ways of the same tagged zone, with this one: per zone key */
  component?: ZoneComponent
}

/** The ways of one tagged zone that are connected to each other, and how they state the zone */
export type ZoneComponent = {
  zone: string
  ways: number
  /** How many of its ways use each scheme of tagging the speed (a way can use several) */
  schemes: Partial<Record<SpeedScheme, number>>
}

export type Analysis = {
  segments: Segment[]
  byWay: Map<string, WayResult>
  /** The road ways at each node */
  waysAt: Map<string, string[]>
}

/** What the analysis reads of an entity: the model's entities have this shape */
export type GraphEntity = {
  readonly id: string
  readonly tags: Tags
  readonly nodes?: readonly string[]
  readonly loc?: readonly [number, number]
}

type Entities = ReadonlyMap<string, GraphEntity | undefined>

/** The part of the model's Graph the analysis reads (`editor.history.staging.graph`) */
export type GraphLike = {
  readonly base: { readonly entities: Entities }
  readonly local: { readonly entities: Entities }
  hasEntity(id: string): GraphEntity | undefined
}

/** Every way of the graph: the base's that no edit replaced, then the edited ones */
function* waysOf(graph: GraphLike): Generator<GraphEntity> {
  const local = graph.local.entities
  for (const [id, entity] of graph.base.entities)
    if (entity?.nodes !== undefined && !local.has(id)) yield entity
  for (const entity of local.values()) if (entity?.nodes !== undefined) yield entity
}

/** The signals of a tag set, kept while the entity's tags are the same object */
const signalCache = new WeakMap<object, ZoneSignals>()
function signalsOf(tags: Tags): ZoneSignals {
  let signals = signalCache.get(tags)
  if (!signals) signalCache.set(tags, (signals = zoneSignals(tags)))
  return signals
}

/** The primary role of a segment in a tagged zone: the zone that matters most for the person mapping */
function zoneRole(signals: ZoneSignals): ZoneRole | undefined {
  if (signals.pedestrian) return 'pedestrian'
  if (signals.living) return 'living'
  if (signals.bicycle) return 'bicycle'
  if (signals.speed !== undefined && signals.speedSource === 'tag') return 'speed'
  return undefined
}

/** Whether a way's own speed says it is not part of a speed zone */
function outsideReason(signals: ZoneSignals, zone: string): OutsideReason | undefined {
  if (signals.speedBySign) return 'sign'
  if (zone.startsWith('speed:') && signals.speedLimit !== undefined)
    if (String(signals.speedLimit) !== zone.slice('speed:'.length)) return 'maxspeed'
  if (signals.checked) return 'checked'
  return undefined
}

/** The roles of all loaded roads. A pure function of the graph's ways. */
export function analyse(graph: GraphLike): Analysis {
  const roads: { way: GraphEntity; signals: ZoneSignals; keys: string[] }[] = []
  const uses = new Map<string, number>()
  const waysAt = new Map<string, string[]>()
  for (const way of waysOf(graph)) {
    if (!isRoad(way.tags)) continue
    const signals = signalsOf(way.tags)
    roads.push({ way, signals, keys: zoneKeys(signals) })
    for (const id of way.nodes!) {
      uses.set(id, (uses.get(id) ?? 0) + 1)
      const at = waysAt.get(id)
      if (at === undefined) waysAt.set(id, [way.id])
      else if (!at.includes(way.id)) at.push(way.id)
    }
  }

  // segments, cut where two road ways meet (or one way meets itself)
  const segments: Segment[] = []
  const byWay = new Map<string, WayResult>()
  /** The zone keys of the segments that end at a node, with the segment, to leave out the segment itself */
  const ends = new Map<string, { segment: Segment; keys: string[] }[]>()
  const addEnd = (node: string, segment: Segment, keys: string[]) => {
    let list = ends.get(node)
    if (!list) ends.set(node, (list = []))
    list.push({ segment, keys })
  }
  for (const { way, signals, keys } of roads) {
    const nodes = way.nodes!
    const result: WayResult = { signals, keys, segments: [] }
    byWay.set(way.id, result)
    let start = 0
    for (let i = 1; i < nodes.length; i++) {
      if (i < nodes.length - 1 && (uses.get(nodes[i]!) ?? 0) < 2) continue
      const segment: Segment = { wayId: way.id, nodes: nodes.slice(start, i + 1) }
      segments.push(segment)
      result.segments.push(segment)
      addEnd(nodes[start]!, segment, keys)
      addEnd(nodes[i]!, segment, keys)
      start = i
    }
  }

  const zonesAt = (node: string | undefined, self: Segment): Set<string> => {
    const zones = new Set<string>()
    for (const end of ends.get(node ?? '') ?? []) {
      if (end.segment === self) continue
      for (const key of end.keys) zones.add(key)
    }
    return zones
  }

  for (const [wayId, result] of byWay) {
    const { signals, keys } = result
    const way = graph.hasEntity(wayId)
    const calming = keys.filter(isCalmingZone)
    const role = zoneRole(signals)
    for (const segment of result.segments) {
      if (role) {
        segment.role = role
        continue
      }
      const from = zonesAt(segment.nodes[0], segment)
      const to = zonesAt(segment.nodes[segment.nodes.length - 1], segment)
      if (calming.length === 0 && way !== undefined && isGapStreet(way.tags)) {
        // a zone on both ends that this segment is not in: the tagged zones only, parking of another name too
        const shared = [...from].filter(
          (key) => to.has(key) && !key.startsWith('speed_assumed:') && !keys.includes(key),
        )
        const zone = shared.find((key) => !key.startsWith('parking:')) ?? shared[0]
        if (zone !== undefined) {
          const reason = outsideReason(signals, zone)
          segment.zone = zone
          if (reason) {
            segment.role = 'outside'
            segment.reason = reason
          } else segment.role = 'gap'
          continue
        }
      }
      if (signals.speedSource === 'maxspeed') {
        const zone = `speed:${signals.speed}`
        if (from.has(zone) || to.has(zone)) {
          segment.role = 'candidate'
          segment.zone = zone
        } else segment.role = 'assumed'
        continue
      }
      if (signals.parking !== undefined) segment.role = 'parking'
    }
  }

  connectZones(roads, byWay)
  return { segments, byWay, waysAt }
}

/**
 * The connected zone `zone` next to a way: the component of a way of that zone that shares a node with it (the
 * largest, when several touch). For a gap or candidate, it says how the zone it should join is tagged.
 */
export function neighbourComponent(
  analysis: Analysis,
  wayId: string,
  nodes: readonly string[],
  zone: string,
): ZoneComponent | undefined {
  let best: ZoneComponent | undefined
  for (const node of nodes)
    for (const other of analysis.waysAt.get(node) ?? []) {
      if (other === wayId) continue
      const component = analysis.byWay.get(other)?.component
      if (component?.zone === zone && (!best || component.ways > best.ways)) best = component
    }
  return best
}

/** Joins the ways of each tagged zone that share a node into components, and counts how each states the zone */
function connectZones(
  roads: readonly { way: GraphEntity; keys: string[]; signals: ZoneSignals }[],
  byWay: Map<string, WayResult>,
) {
  // per zone key: union-find over the ways of that zone, joined through their nodes
  const parent = new Map<string, string>()
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    let node = id
    while (node !== root) {
      const next = parent.get(node)!
      parent.set(node, root)
      node = next
    }
    return root
  }
  const firstAt = new Map<string, string>()
  for (const { way, keys } of roads) {
    for (const key of keys) {
      if (!isCalmingZone(key)) continue
      const id = `${key}|${way.id}`
      if (!parent.has(id)) parent.set(id, id)
      for (const node of way.nodes!) {
        const at = `${key}|${node}`
        const other = firstAt.get(at)
        if (other === undefined) firstAt.set(at, id)
        else parent.set(find(id), find(other))
      }
    }
  }
  const components = new Map<string, ZoneComponent>()
  for (const { way, keys, signals } of roads) {
    // the component of the way's main tagged zone: its speed zone, else its first calming zone
    const key = keys.find((k) => k.startsWith('speed:')) ?? keys.find(isCalmingZone)
    if (key === undefined) continue
    const root = find(`${key}|${way.id}`)
    let component = components.get(root)
    if (!component) components.set(root, (component = { zone: key, ways: 0, schemes: {} }))
    component.ways++
    if (key.startsWith('speed:'))
      for (const scheme of signals.schemes)
        component.schemes[scheme] = (component.schemes[scheme] ?? 0) + 1
    byWay.get(way.id)!.component = component
  }
}

/** The last analysis per graph, with what it was made from: the graph changes in place (a load, an edit) */
const cache = new WeakMap<object, { version: unknown; size: number; analysis: Analysis }>()

/**
 * `analyse` for the editor's staging graph, made again only when the graph's version (`v`) or the size of its loaded
 * data changed: the map and the inspector read the same analysis.
 */
export function analysisOf(graph: GraphLike & { v?: unknown }): Analysis {
  const size = graph.base.entities.size + graph.local.entities.size
  const kept = cache.get(graph)
  if (kept && kept.version === graph.v && kept.size === size) return kept.analysis
  const analysis = analyse(graph)
  cache.set(graph, { version: graph.v, size, analysis })
  return analysis
}
