/**
 * Which zones a way belongs to, from its own tags. A port of TILDA's `zone_signals.lua` and `zone_signs.lua`
 * (tilda-geo, `processing/topics/trafficSigns/helper/`, branch `traffic-signs`), so Maid colours a way as the map on
 * osm-verkehrswende.org counts it. Pure: no graph, no React.
 *
 * - Tempo zone: `DE:zone30|20|10` in `maxspeed:type` or `source:maxspeed`, `zone:maxspeed=DE:30|20|10` or the
 *   zone sign 274.1 in `traffic_sign` (`274.1-20` and `274.1[20]` state the speed, the plain sign means 30).
 * - Bicycle zone: `DE:bicycle_zone` in `maxspeed:type` or `source:maxspeed`, or the sign 244.3.
 * - Living street: `highway=living_street` or the sign 325.1 (325); pedestrian zone: `highway=pedestrian` or 242.1 (242).
 * - Parking zone: `zone:parking=*` (not `no`, `none`) or the sign 290.1 or 314.1.
 * - Assumed: `highway=residential|living_street|unclassified` or a public service road (see isPublicService) with `maxspeed=30|20|10`, no zone signal for the speed
 *   and no sign along the road that states it (`maxspeed:type=sign`, `source:maxspeed=sign`).
 *
 * As TILDA since tilda-geo `c2bd2a465` (2026-12-16, `maxspeed_type_value.lua`): `maxspeed:type` and `source:maxspeed` count the
 * same, in every spelling the speed limit field reads (`normalizeType`: `DE:zone:30`, `de:zone30`, `DE;zone30`), since
 * OSM has no standard for which of them to use and both can be set (Tobias, 2026-12-15). `DE:zone` without a number takes the speed from `maxspeed` (about 19,000 ways in
 * Germany). Counts: docs/research/maxspeed-tagging-wiki.md. Only TILDA also reads a zone value in `maxspeed` itself
 * (`maxspeed=DE:zone30`), `DE:30` in the two keys, `zone` and `zone30` without a country, and `DE:sign`.
 */
import { normalizeType, typeOf } from '@osm-editor-kit/maid-maxspeed'

export type Tags = Readonly<Record<string, string | undefined>>

export type ZoneClass = 'speed' | 'bicycle' | 'living' | 'pedestrian' | 'parking'

export type ZoneSignals = {
  /** The speed of the zone, `30`, `20` or `10`: stated by a zone signal (`speedSource` `tag`) or only assumed */
  speed?: string
  speedSource?: 'tag' | 'maxspeed'
  /** The kind of limit, normalized: `maxspeed:type`, else a kind of limit in `source:maxspeed` (`sign`, `DE:zone30`) */
  limit?: string
  /** `maxspeed:type` is there, whatever it says */
  hasType: boolean
  /** A bicycle road (Fahrradstraße): it can lie in a speed zone, and its kind of limit stays */
  bicycleRoad: boolean
  /** The plain `maxspeed` as a whole number */
  speedLimit?: number
  /** A sign along the road states the speed (`maxspeed:type=sign`, `source:maxspeed=sign`): not part of a zone */
  speedBySign: boolean
  bicycle: boolean
  living: boolean
  pedestrian: boolean
  /** The name of the parking zone, `yes` for a parking zone sign without a name */
  parking?: string
}

/** Zone signs by zone class. A sign is matched by its exact number, so `325.2` (end of a living street) is none. */
const ZONE_SIGNS: Record<ZoneClass, readonly string[]> = {
  speed: ['274.1'],
  bicycle: ['244.3'],
  living: ['325.1', '325'],
  pedestrian: ['242.1', '242'],
  parking: ['290.1', '314.1'],
}

const CLASS_BY_NUMBER = new Map<string, ZoneClass>()
for (const [zoneClass, numbers] of Object.entries(ZONE_SIGNS) as [ZoneClass, readonly string[]][])
  for (const number of numbers) CLASS_BY_NUMBER.set(number, zoneClass)

/** The number of one sign: `DE:274.1-20` gives `274.1`, `DE:325.2` gives `325.2` */
export function signNumber(sign: string): string | undefined {
  const bare = sign.trim().replace(/^DE:/, '').trimStart()
  return /^\d+\.?\d*/.exec(bare)?.[0]
}

/** Whether a sign value (signs separated by `;` or `,`) has a sign of the zone class */
export function hasZoneClass(value: string | undefined, zoneClass: ZoneClass): boolean {
  if (value === undefined) return false
  for (const sign of value.split(/[,;]/)) {
    if (sign.trim() === '') continue
    const number = signNumber(sign)
    if (number !== undefined && CLASS_BY_NUMBER.get(number) === zoneClass) return true
  }
  return false
}

/**
 * The sign values of a way per direction, as TILDA's `sign_slots.lua`: `traffic_sign` counts for both directions unless
 * `traffic_sign:forward` or `:backward` is there, which overrule it. The direction itself does not matter here.
 */
export function signValues(tags: Tags): string[] {
  const base = tags.traffic_sign
  const forward = tags['traffic_sign:forward']
  const backward = tags['traffic_sign:backward']
  const values =
    forward === undefined && backward === undefined ? [base] : [forward ?? base, backward]
  return values.filter((value): value is string => value !== undefined)
}

function signsHave(values: readonly string[], zoneClass: ZoneClass) {
  return values.some((value) => hasZoneClass(value, zoneClass))
}

const ZONE_SPEEDS = new Set(['10', '20', '30'])

/**
 * The speed of a zone value in `maxspeed:type` or `source:maxspeed`, whatever its spelling. `DE:zone` has no number: the
 * speed is the way's `maxspeed`.
 */
function speedFromType(value: string | undefined, maxspeed: number | undefined) {
  if (value === undefined) return undefined
  const match = /^DE:zone(\d*)$/.exec(normalizeType(value))
  if (!match) return undefined
  const speed = match[1] === '' ? String(maxspeed) : match[1]!
  return ZONE_SPEEDS.has(speed) ? speed : undefined
}

/** The speed of `zone:maxspeed`: `DE:30` or `30`, and the spellings `DE30`, `DE:zone30`, `DE:zone:30` */
function speedFromZone(value: string | undefined) {
  const speed = /^\s*(?:DE:?)?(?:zone:?)?(\d+)\s*$/i.exec(value ?? '')?.[1]
  return speed !== undefined && ZONE_SPEEDS.has(speed) ? speed : undefined
}

/** Whether `maxspeed:type` or `source:maxspeed` has a kind of limit */
function hasType(tags: Tags, type: string) {
  return [tags['maxspeed:type'], tags['source:maxspeed']].some(
    (value) => value !== undefined && normalizeType(value) === type,
  )
}

/** The speed of the zone sign 274.1 on the way: `274.1-20` and `274.1[20]` state it, the plain sign means 30 */
function speedFromSign(values: readonly string[]): string | undefined {
  if (!signsHave(values, 'speed')) return undefined
  for (const value of values) {
    const speed = /274\.1-(\d+)/.exec(value)?.[1] ?? /274\.1\[(\d+)\]/.exec(value)?.[1]
    if (speed !== undefined && ZONE_SPEEDS.has(speed)) return speed
  }
  return '30'
}

/** A sign along the road states the speed limit, so the way is not part of a zone */
export function speedBySign(tags: Tags): boolean {
  return hasType(tags, 'sign')
}

const ASSUMED_HIGHWAYS = new Set(['residential', 'living_street', 'unclassified'])

/** The plain `maxspeed` as a whole number, undefined when it is none (`50 mph`, `30.5`, `walk`) */
function wholeNumber(value: string | undefined): number | undefined {
  if (value === undefined || !/^\s*\d+\s*$/.test(value)) return undefined
  return Number(value)
}

const NO_PARKING_ZONE = new Set(['no', 'none'])

/** The name of the parking zone from `zone:parking`; `no` and `none` state that there is none */
function parkingZoneName(value: string | undefined): string | undefined {
  if (value === undefined || NO_PARKING_ZONE.has(value)) return undefined
  const name = value.trim()
  return name === '' ? undefined : name
}

/** Which zones a way belongs to, from every tag that states it. A way can be in several zones at once. */
export function zoneSignals(tags: Tags): ZoneSignals {
  const values = signValues(tags)
  const speedLimit = wholeNumber(tags.maxspeed)
  const byType = speedFromType(tags['maxspeed:type'], speedLimit)
  const byZone = speedFromZone(tags['zone:maxspeed'])
  const bySource = speedFromType(tags['source:maxspeed'], speedLimit)
  const bySign = speedFromSign(values)
  const sign = speedBySign(tags)
  let speed = byType ?? byZone ?? bySource ?? bySign
  let speedSource: ZoneSignals['speedSource'] = speed === undefined ? undefined : 'tag'
  if (
    speed === undefined &&
    !sign &&
    (ASSUMED_HIGHWAYS.has(tags.highway ?? '') || isPublicService(tags)) &&
    speedLimit !== undefined &&
    ZONE_SPEEDS.has(String(speedLimit))
  ) {
    speed = String(speedLimit)
    speedSource = 'maxspeed'
  }
  let parking = parkingZoneName(tags['zone:parking'])
  if (parking === undefined && signsHave(values, 'parking')) parking = 'yes'
  const signals: ZoneSignals = {
    hasType: tags['maxspeed:type'] !== undefined,
    bicycleRoad:
      tags.bicycle_road === 'yes' ||
      hasType(tags, 'DE:bicycle_road') ||
      values.some((value) => value.split(/[,;]/).some((sign) => signNumber(sign) === '244.1')),
    speedBySign: sign,
    bicycle: hasType(tags, 'DE:bicycle_zone') || signsHave(values, 'bicycle'),
    living: tags.highway === 'living_street' || signsHave(values, 'living'),
    pedestrian: tags.highway === 'pedestrian' || signsHave(values, 'pedestrian'),
  }
  const limit = typeOf(tags).value
  if (limit !== '') signals.limit = limit
  if (speed !== undefined) signals.speed = speed
  if (speedSource !== undefined) signals.speedSource = speedSource
  if (speedLimit !== undefined) signals.speedLimit = speedLimit
  if (parking !== undefined) signals.parking = parking
  return signals
}

/**
 * The zones of a way as keys: `speed:30`, `speed_assumed:30`, `bicycle`, `living`, `pedestrian`, `parking:<name>`, as
 * TILDA's `_trafficSigns_segment_zones`. Two ways are in the same zone when they share a key.
 */
export function zoneKeys(signals: ZoneSignals): string[] {
  const keys: string[] = []
  if (signals.speed !== undefined)
    keys.push(`${signals.speedSource === 'maxspeed' ? 'speed_assumed' : 'speed'}:${signals.speed}`)
  if (signals.bicycle) keys.push('bicycle')
  if (signals.living) keys.push('living')
  if (signals.pedestrian) keys.push('pedestrian')
  if (signals.parking !== undefined) keys.push(`parking:${signals.parking}`)
  return keys
}

/** A zone that calms traffic (not parking, not assumed): a gap can only lie in none of these */
export function isCalmingZone(key: string) {
  return !key.startsWith('parking:') && !key.startsWith('speed_assumed:')
}

/**
 * The highways that form the road network the zones are computed on: TILDA's road class `road`, and public service
 * roads (isPublicService), which Maid adds
 */
export const ROAD_HIGHWAYS: ReadonlySet<string> = new Set([
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'pedestrian',
  'road',
])

/** The highways a gap can be: streets people live in, where a missing zone tag is likely a mistake */
export const GAP_HIGHWAYS: ReadonlySet<string> = new Set([
  'residential',
  'living_street',
  'unclassified',
  'pedestrian',
  'road',
])

/** Service roads that lead onto private ground or only serve one place: not part of a zone */
const PRIVATE_SERVICES: ReadonlySet<string> = new Set([
  'driveway',
  'parking_aisle',
  'drive-through',
])

/** Access values that keep the public out */
const PRIVATE_ACCESS: ReadonlySet<string> = new Set([
  'private',
  'no',
  'customers',
  'permit',
  'delivery',
  'agricultural',
  'forestry',
])

/**
 * A service road the public drives on (no driveway, parking aisle or drive-through, no private access): in a zone it
 * belongs to the zone (Tobias, 2026-12-05). TILDA leaves service roads out; Maid counts these as streets of a zone.
 */
export function isPublicService(tags: Tags) {
  if (tags.highway !== 'service') return false
  if (PRIVATE_SERVICES.has(tags.service ?? '')) return false
  const access = tags['motor_vehicle'] ?? tags.vehicle ?? tags.access
  return !PRIVATE_ACCESS.has(access ?? '')
}

/** Whether a way is part of the road network: a road, not an area */
export function isRoad(tags: Tags) {
  return (ROAD_HIGHWAYS.has(tags.highway ?? '') || isPublicService(tags)) && tags.area !== 'yes'
}

/** Whether a road can be a gap: a street people live in, or a public service road */
export function isGapStreet(tags: Tags) {
  return GAP_HIGHWAYS.has(tags.highway ?? '') || isPublicService(tags)
}
