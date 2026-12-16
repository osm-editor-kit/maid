/**
 * What a person can add to a road so that it joins its zone, or says it does not: the hints of the inspector section,
 * from the analysis of the loaded data (network.ts). Pure: the texts are made in the section.
 *
 * Tagging a speed zone in one way matters where several are mixed (Rixdorf in Neukölln): TILDA reads all of them, but
 * other tools read one. The hint names the scheme most ways of the connected zone use, and adds it; without a majority
 * `maxspeed:type=DE:zone30` with `maxspeed=30`, the key Maid's speed limit field writes.
 */
import { isTypeValue, normalizeType } from '@osm-editor-kit/maid-maxspeed'
import type { OutsideReason, WayResult, ZoneRole } from './network.ts'
import type { SpeedScheme } from './signals.ts'

/** A set of tags to add (or replace) on the way, with what it does */
export type Fix = {
  kind: 'join' | 'scheme' | 'maxspeed' | 'sign'
  set: Record<string, string>
}

export type Hint =
  /** A gap or candidate: the zone it most likely belongs to */
  | { kind: 'gap' | 'candidate'; zone: string; fixes: Fix[] }
  /** Only `maxspeed`: no zone tag, around a whole block */
  | { kind: 'assumed'; speed: string; fixes: Fix[] }
  /** Only `maxspeed`, no whole block and no zone nearby: a street with a speed limit */
  | { kind: 'limit'; speed: string; fixes: Fix[] }
  /** The tags say the street is not part of the zone it lies in */
  | { kind: 'outside'; zone: string; reason: OutsideReason; fixes: Fix[] }
  /** The zone uses another scheme than this way, mostly */
  | { kind: 'scheme'; scheme: SpeedScheme; count: number; ways: number; fixes: Fix[] }
  /** A speed zone without `maxspeed` */
  | { kind: 'maxspeed-missing'; speed: string; fixes: Fix[] }
  /** `maxspeed` differs from the speed of the zone */
  | { kind: 'maxspeed-conflict'; speed: string; maxspeed: number; fixes: Fix[] }

/** The tag of a scheme for a speed: `zone` gives `zone:maxspeed=DE:30` */
export function schemeTag(scheme: SpeedScheme, speed: string): Record<string, string> {
  switch (scheme) {
    case 'type':
      return { 'maxspeed:type': `DE:zone${speed}` }
    case 'source':
      return { 'source:maxspeed': `DE:zone${speed}` }
    case 'sign':
    case 'zone':
      return { 'zone:maxspeed': `DE:${speed}` }
  }
}

/**
 * The scheme most ways of a zone use. `type` when there is none, only the sign (no tag to copy), or as many of another:
 * the three are used about as much in Germany, and Maid writes `maxspeed:type` (Tobias, 2026-12-08 and 2026-12-15;
 * docs/research/maxspeed-tagging-wiki.md)
 */
export function majorityScheme(schemes: Partial<Record<SpeedScheme, number>>): {
  scheme: SpeedScheme
  count: number
} {
  let best: { scheme: SpeedScheme; count: number } = { scheme: 'type', count: 0 }
  for (const scheme of ['type', 'zone', 'source'] as const) {
    const count = schemes[scheme] ?? 0
    if (count > best.count) best = { scheme, count }
  }
  return best
}

/** The tags that put a way into a zone (`speed:30`, `bicycle`, `living`, `pedestrian`, `parking:A`) */
export function joinTags(
  zone: string,
  scheme: SpeedScheme = 'type',
): Record<string, string> | undefined {
  if (zone.startsWith('speed:')) {
    const speed = zone.slice('speed:'.length)
    return { maxspeed: speed, ...schemeTag(scheme, speed) }
  }
  // as a bicycle road and a tempo 30 zone are tagged; there are too few bicycle zones yet to follow a majority (Tobias, 2026-12-16)
  if (zone === 'bicycle') return { maxspeed: '30', 'maxspeed:type': 'DE:bicycle_zone' }
  if (zone === 'living') return { highway: 'living_street' }
  if (zone === 'pedestrian') return { highway: 'pedestrian' }
  if (zone.startsWith('parking:')) {
    const name = zone.slice('parking:'.length)
    return name === 'yes' ? undefined : { 'zone:parking': name }
  }
  return undefined
}

/** The fix that says a street is not part of the zone: a sign along it states the speed (TILDA reads it) */
const NOT_IN_ZONE: Fix = { kind: 'sign', set: { 'maxspeed:type': 'sign' } }

/** The roles of a way's segments, most pressing first: a way with one gap segment is a gap */
const PRESSING: readonly ZoneRole[] = ['gap', 'candidate', 'outside', 'assumed']

/** The role of the way as the section heads it: the most pressing of its segments, else the first one's */
export function wayRole(result: WayResult): ZoneRole | undefined {
  for (const role of PRESSING) if (result.segments.some((s) => s.role === role)) return role
  return result.segments.find((s) => s.role !== undefined)?.role
}

/**
 * The hints for one way. The scheme of a fix that adds a speed zone is the one the neighbouring zone uses most (`neighbourScheme`).
 */
export function hintsOf(
  result: WayResult,
  neighbourScheme: (zone: string) => SpeedScheme = () => 'type',
): Hint[] {
  const hints: Hint[] = []
  const { signals, component } = result
  const segment = (role: ZoneRole) => result.segments.find((s) => s.role === role)
  const join = (zone: string): Fix[] => {
    const set = joinTags(zone, neighbourScheme(zone))
    return set ? [{ kind: 'join', set }] : []
  }

  const gap = segment('gap')
  if (gap?.zone)
    hints.push({
      kind: 'gap',
      zone: gap.zone,
      fixes: [...join(gap.zone), NOT_IN_ZONE],
    })
  const candidate = segment('candidate')
  if (candidate?.zone && !gap)
    hints.push({
      kind: 'candidate',
      zone: candidate.zone,
      fixes: [...join(candidate.zone), NOT_IN_ZONE],
    })
  const outside = segment('outside')
  if (outside?.zone && outside.reason)
    hints.push({ kind: 'outside', zone: outside.zone, reason: outside.reason, fixes: [] })
  if (segment('assumed') && !gap && !candidate && signals.speed !== undefined)
    hints.push({
      kind: 'assumed',
      speed: signals.speed,
      fixes: [...join(`speed:${signals.speed}`), NOT_IN_ZONE],
    })
  if (
    signals.speedSource === 'maxspeed' &&
    signals.speed !== undefined &&
    !result.segments.some((s) => s.role === 'gap' || s.role === 'candidate' || s.role === 'assumed')
  )
    hints.push({
      kind: 'limit',
      speed: signals.speed,
      fixes: [...join(`speed:${signals.speed}`), NOT_IN_ZONE],
    })

  if (signals.speedSource === 'tag' && signals.speed !== undefined) {
    const speed = signals.speed
    if (signals.speedLimit === undefined)
      hints.push({
        kind: 'maxspeed-missing',
        speed,
        fixes: [{ kind: 'maxspeed', set: { maxspeed: speed } }],
      })
    else if (String(signals.speedLimit) !== speed)
      hints.push({ kind: 'maxspeed-conflict', speed, maxspeed: signals.speedLimit, fixes: [] })
    if (component && component.ways > 1) {
      const { scheme, count } = majorityScheme(component.schemes)
      if (count > 0 && !signals.schemes.includes(scheme))
        hints.push({
          kind: 'scheme',
          scheme,
          count,
          ways: component.ways,
          fixes: [{ kind: 'scheme', set: schemeTag(scheme, speed) }],
        })
    }
  }
  return hints
}

/** The tags of the way after a fix: the fix's tags replace or add, nothing is removed */
export function applyFix(tags: Readonly<Record<string, string>>, fix: Fix): Record<string, string> {
  const after = { ...tags, ...fix.set }
  // a kind of limit in `source:maxspeed` would say the same or the opposite of the new one; a free-text source stays
  const source = after['source:maxspeed']
  if (fix.set['maxspeed:type'] !== undefined && source !== undefined && isTypeValue(source)) {
    if (normalizeType(source) !== fix.set['maxspeed:type']) delete after['source:maxspeed']
  }
  return after
}

/** Whether the way already has every tag of the fix */
export function fixDone(tags: Readonly<Record<string, string | undefined>>, fix: Fix) {
  return Object.entries(fix.set).every(([key, value]) => tags[key] === value)
}
