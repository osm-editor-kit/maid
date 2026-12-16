/**
 * What a person can say about a road and its zone: the suggestions of the inspector section, from the analysis of the
 * loaded data (network.ts). Pure: the texts are made in the section.
 *
 * The rule (Tobias, 2026-12-16; docs/research/maxspeed-type-keys-discourse.md):
 * - `maxspeed:type` says what holds on the road itself. Every suggestion sees to it that it is set, whatever keys the
 *   neighbours use.
 * - `zone:maxspeed` only comes with an exception inside a speed zone: a sign with another speed, or a bicycle road.
 * - No suggestion replaces `maxspeed:type=sign` or `DE:bicycle_road`, and a road with all of it gets none.
 */
import { isTypeValue, normalizeType } from '@osm-editor-kit/maid-maxspeed'
import type { WayResult, ZoneRole } from './network.ts'
import type { ZoneSignals } from './signals.ts'

/** One answer: its tags, and the speeds a person picks `maxspeed` from when only the sign in the street tells it */
export type Fix = {
  /**
   * `join` the zone holds on the road, `sign` a sign along it states its speed, `around` the zone around an exception,
   * `limit` the missing kind of limit or speed of a road whose zone is clear
   */
  kind: 'join' | 'sign' | 'around' | 'limit'
  set: Record<string, string>
  pick?: readonly string[]
}

export type HintKind =
  /** In no zone, with both ends at the same zone */
  | 'gap'
  /** Only `maxspeed`, near a zone of that speed */
  | 'candidate'
  /** Only `maxspeed`, around a whole block */
  | 'assumed'
  /** Only `maxspeed`, no whole block and no zone nearby: a street with a speed limit */
  | 'limit'
  /** Another `maxspeed` than the zone around it or its own zone tag, and no kind of limit that explains it */
  | 'conflict'
  /** A sign states the speed, inside a speed zone */
  | 'sign'
  /** A bicycle road inside a speed zone */
  | 'bicycle-road'
  /** In a zone, but `maxspeed` or the kind of limit is missing */
  | 'incomplete'

export type Hint = {
  kind: HintKind
  /** The zone it is about (`speed:30`); none for a bicycle road outside a zone */
  zone?: string
  /** The road's own speed, when `maxspeed` has one */
  speed?: string
  fixes: Fix[]
}

const SPEEDS = ['10', '20', '30'] as const

/** The speed of a speed zone's key: `speed:30` gives `30` */
function zoneSpeed(zone: string): string | undefined {
  return zone.startsWith('speed:') ? zone.slice('speed:'.length) : undefined
}

/** The tags that put a way into a zone (`speed:30`, `bicycle`, `living`, `pedestrian`, `parking:A`) */
export function joinTags(zone: string): Record<string, string> | undefined {
  const speed = zoneSpeed(zone)
  if (speed !== undefined) return { maxspeed: speed, 'maxspeed:type': `DE:zone${speed}` }
  // as a bicycle road and a tempo 30 zone are tagged (Tobias, 2026-12-16)
  if (zone === 'bicycle') return { maxspeed: '30', 'maxspeed:type': 'DE:bicycle_zone' }
  if (zone === 'living') return { highway: 'living_street' }
  if (zone === 'pedestrian') return { highway: 'pedestrian' }
  if (zone.startsWith('parking:')) {
    const name = zone.slice('parking:'.length)
    return name === 'yes' ? undefined : { 'zone:parking': name }
  }
  return undefined
}

/** The roles of a way's segments, most pressing first: a way with one gap segment is a gap */
const PRESSING: readonly ZoneRole[] = ['gap', 'candidate', 'outside', 'assumed']

/** The role of the way as the section heads it: the most pressing of its segments, else the first one's */
export function wayRole(result: WayResult): ZoneRole | undefined {
  for (const role of PRESSING) if (result.segments.some((s) => s.role === role)) return role
  return result.segments.find((s) => s.role !== undefined)?.role
}

/** Why a road inside a speed zone does not follow the zone: a bicycle road, or a sign with another speed */
export type Exception = { kind: 'sign' | 'bicycle-road'; zone: string }

/**
 * The exception a road is in the speed zone it lies in or names in `zone:maxspeed`. A sign with the zone's own speed
 * is none.
 */
export function exceptionOf(result: WayResult): Exception | undefined {
  const { signals } = result
  const tagged = signals.speedSource === 'tag' ? `speed:${signals.speed}` : undefined
  const role = wayRole(result)
  const around =
    role === 'gap' || role === 'outside'
      ? result.segments.find((segment) => segment.role === role)?.zone
      : undefined
  const zone = tagged ?? around
  const speed = zone === undefined ? undefined : zoneSpeed(zone)
  if (zone === undefined || speed === undefined) return undefined
  // the kind of limit says that the zone holds
  if (tagged !== undefined && signals.limit?.startsWith('DE:zone')) return undefined
  if (signals.bicycleRoad) return { kind: 'bicycle-road', zone }
  if (signals.speedBySign && String(signals.speedLimit) !== speed) return { kind: 'sign', zone }
  return undefined
}

/** "A sign along the road states its speed": inside a speed zone with another speed, the zone is kept too */
function signFix(signals: ZoneSignals, around?: string): Fix {
  const speed = around === undefined ? undefined : zoneSpeed(around)
  const set: Record<string, string> = { 'maxspeed:type': 'sign' }
  if (speed !== undefined && String(signals.speedLimit) !== speed)
    set['zone:maxspeed'] = `DE:${speed}`
  return { kind: 'sign', set, ...pickOf(signals, around) }
}

/** The speeds to pick when `maxspeed` has none, without the zone's own: a sign with that speed is no exception */
function pickOf(signals: ZoneSignals, around?: string): Pick<Fix, 'pick'> {
  if (signals.speedLimit !== undefined) return {}
  const own = around === undefined ? undefined : joinTags(around)?.maxspeed
  return { pick: SPEEDS.filter((speed) => speed !== own) }
}

function joinFix(zone: string): Fix[] {
  const set = joinTags(zone)
  return set ? [{ kind: 'join', set }] : []
}

/** What an exception inside a speed zone still misses: the zone, the kind of limit, the speed */
function exceptionHint({ kind, zone }: Exception, signals: ZoneSignals): Hint | undefined {
  const set: Record<string, string> = {}
  if (signals.speedSource !== 'tag') set['zone:maxspeed'] = `DE:${zoneSpeed(zone)}`
  // a kind of limit in `source:maxspeed` is enough on its own; with the zone it is written out
  if (!signals.hasType && (signals.limit === undefined || 'zone:maxspeed' in set))
    set['maxspeed:type'] = kind === 'sign' ? 'sign' : 'DE:bicycle_road'
  if (kind === 'bicycle-road' && signals.speedLimit === undefined) set.maxspeed = '30'
  const pick = kind === 'sign' ? pickOf(signals, zone) : {}
  if (Object.keys(set).length === 0 && pick.pick === undefined) return undefined
  const fix: Fix = { kind: 'zone:maxspeed' in set ? 'around' : 'limit', set, ...pick }
  return hint(kind, zone, signals, [fix])
}

function hint(kind: HintKind, zone: string | undefined, signals: ZoneSignals, fixes: Fix[]): Hint {
  return {
    kind,
    ...(zone === undefined ? {} : { zone }),
    ...(signals.speedLimit === undefined ? {} : { speed: String(signals.speedLimit) }),
    fixes,
  }
}

/** The suggestion for one way: one question at most, in the order of `wayRole`. Undefined when nothing is missing. */
export function hintOf(result: WayResult): Hint | undefined {
  const { signals } = result
  const exception = exceptionOf(result)
  if (exception) return exceptionHint(exception, signals)

  if (signals.speedSource === 'tag') {
    const zone = `speed:${signals.speed}`
    const speed = signals.speed!
    if (signals.speedLimit !== undefined && String(signals.speedLimit) !== speed)
      return hint('conflict', zone, signals, [...joinFix(zone), signFix(signals, zone)])
    const set: Record<string, string> = {}
    if (signals.speedLimit === undefined) set.maxspeed = speed
    if (signals.limit === undefined) set['maxspeed:type'] = `DE:zone${speed}`
    if (Object.keys(set).length === 0) return undefined
    return hint('incomplete', zone, signals, [{ kind: 'limit', set }])
  }

  const role = wayRole(result)
  const zone = result.segments.find((segment) => segment.role === role)?.zone
  if (signals.bicycleRoad) {
    // no speed zone around it: a parking zone can cover it, and the kind of limit can be missing
    if (role === 'gap' && zone?.startsWith('parking:'))
      return hint('gap', zone, signals, joinFix(zone))
    if (signals.limit !== undefined) return undefined
    const set = { 'maxspeed:type': 'DE:bicycle_road' }
    return hint('bicycle-road', undefined, signals, [{ kind: 'limit', set }])
  }
  if (role === 'gap' && zone !== undefined)
    return hint('gap', zone, signals, [...joinFix(zone), signFix(signals, zone)])
  if (role === 'candidate' && zone !== undefined)
    return hint('candidate', zone, signals, [...joinFix(zone), signFix(signals)])
  if (role === 'outside' && zone !== undefined) {
    if (signals.speedBySign) return hint('sign', zone, signals, [])
    return hint('conflict', zone, signals, [signFix(signals, zone), ...joinFix(zone)])
  }
  if (signals.speedSource === 'maxspeed') {
    const own = `speed:${signals.speed}`
    const kind = role === 'assumed' ? 'assumed' : 'limit'
    return hint(kind, own, signals, [...joinFix(own), signFix(signals)])
  }
  return undefined
}

/** The tags of the way after a fix, with the speed picked for it: they replace or add, nothing else is removed */
export function applyFix(
  tags: Readonly<Record<string, string>>,
  fix: Fix,
  picked?: string,
): Record<string, string> {
  const after = { ...tags, ...fix.set }
  if (fix.pick && picked !== undefined) after.maxspeed = picked
  // a kind of limit in `source:maxspeed` would say the same or the opposite of the new one; a free-text source stays
  const source = after['source:maxspeed']
  if (fix.set['maxspeed:type'] !== undefined && source !== undefined && isTypeValue(source)) {
    if (normalizeType(source) !== fix.set['maxspeed:type']) delete after['source:maxspeed']
  }
  return after
}
