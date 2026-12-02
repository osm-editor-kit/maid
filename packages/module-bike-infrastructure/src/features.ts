import { resolveWayStyle, tagClasses } from '@osm-editor-kit/maid-style'
/**
 * The bicycle infrastructure of one way as GeoJSON features: TILDA's processing (`processBikelanes`) splits the way into
 * its centre line (`self`) and its road sides (`left`, `right`, of the `cycleway` or the `sidewalk`) and gives each its
 * category. Each part with infrastructure becomes one LineString on the way's own nodes; the side is a property, the
 * layer's `line-offset` moves it to its side of the road (as the parking module does). Pure: no MapLibre, no React.
 */
import { processBikelanes, type OsmTags } from '@tilda-geo/bicycle-infrastructure'
import type { Feature, LineString, Point } from 'geojson'
import { groupOf, subcategoryOf, type GroupId } from './groups.ts'

/** A way as the features need it: its id, its tags and its coordinates (lon, lat) */
export type BikeWay = {
  id: string
  tags: Readonly<Record<string, string | undefined>>
  coordinates: [number, number][]
}

export type Side = 'self' | 'left' | 'right'

/** What a feature carries for the layers. Optional ones are left out when they do not apply. */
export type BikeProperties = {
  /** `infra`: a part with bicycle infrastructure. `separate`: a road side whose cycleway is a way of its own. */
  kind: 'infra' | 'separate'
  wayId: string
  side: Side
  /** `sidewalk` for a sidewalk where bicycles are allowed: drawn further out than the cycleway of the same side */
  prefix?: 'cycleway' | 'sidewalk'
  /** The TILDA category, e.g. `cycleway_adjoining` */
  category?: string
  group?: GroupId
  colour?: string
  dashed?: boolean
  /**
   * For the paths of the categories with the sidepath question: `yes` runs along a road (`_adjoining`), `no` on its
   * own (`_isolated`), `unknown` when TILDA cannot tell (`_adjoiningOrIsolated`). Left out for the other categories.
   */
  sidepath?: 'yes' | 'no' | 'unknown'
  /** The traffic sign of the part, as tagged (`DE:239,1022-10`); its image is drawn by the sign point (signFeature) */
  sign?: string
  /** `construction`, `temporary`, ... of TILDA: drawn lighter */
  lifecycle?: string
  /**
   * The riding direction of the part against the drawing direction of the way (ridingDirection): 1 with it, -1
   * against it, 2 both ways, 0 not tagged where it should be (a track, a path). Left out where TILDA gives none.
   */
  dir?: 1 | -1 | 2 | 0
  /**
   * For a road side: the width of the road as the editor draws it (iD's casing, in px), from OSM zoom 17 and below it.
   * The side line sits right at that edge, so it reads as part of the road and not as a way of its own.
   */
  road?: number
  roadLow?: number
}

/** Highways TILDA looks at; any other way has no bicycle infrastructure and is not processed */
const HIGHWAY = 'highway'

/**
 * The riding direction of a part (BikeProperties.dir), from TILDA's result (ADR 0017): `oneway` says whether bicycles
 * ride one way, `_lineReversed` whether that way is against the drawing direction (tilda-geo `line_direction.lua`: a
 * road side follows its side rule, the way itself runs against its line on `oneway=-1` or `oneway:bicycle=-1`).
 *
 * What is tagged counts as it is: `yes` one way, `no` and `car_not_bike` both ways. TILDA's guesses count only where
 * they are safe (Tobias, 2026-11-27): a lane painted on the carriageway runs with the traffic beside it (`implicit_yes`,
 * on the left of a two-way road against the line, the default of `cycleway:left:oneway`), and a road (a bicycle road),
 * a crossing or a link on the carriageway is two-way unless tagged. A track or a way of its own (a cycleway, a path, a sidewalk where bicycles may ride)
 * should say how it is ridden: without a tag it gets 0, drawn as "not tagged". The TILDA checklist says the same: it
 * shows such a oneway as not tagged (`assumed`) or as a guess (`guess`).
 */
export function ridingDirection(result: {
  _side: Side
  oneway?: string
  _lineReversed?: boolean
  category?: string
}): BikeProperties['dir'] {
  const { oneway } = result
  if (oneway === undefined) return undefined
  const along = result._lineReversed ? -1 : 1
  if (oneway === 'yes') return along
  if (oneway === 'no' || oneway === 'car_not_bike') return 2
  const group = result.category === undefined ? undefined : groupOf(result.category)?.id
  const onCarriageway = group === 'lane' || group === 'sharedMotor'
  if (result._side !== 'self' && onCarriageway) return oneway === 'implicit_yes' ? along : 2
  // the way itself on the carriageway (a crossing, a link, a shared lane) or a bicycle road: two-way unless tagged
  if (onCarriageway || result.category?.startsWith('bicycleRoad')) return 2
  return 0
}

const SIDEPATH: Record<string, BikeProperties['sidepath']> = {
  adjoining: 'yes',
  isolated: 'no',
  adjoiningOrIsolated: 'unknown',
}

/** The properties of a sign point: the sign's value and the side it stands on */
export type SignProperties = {
  kind: 'sign'
  wayId: string
  side: Side
  sign: string
  /** Degrees clockwise: the sign turned with the line, kept upright (between -90 and 90) */
  rotate: number
  /**
   * For a road side: whether its side of the way is the image's top (the image then stands on the point and grows away
   * from the road), else it hangs from it. With `road` and `prefix` the layer moves it beside the side line (signLook).
   */
  above?: boolean
  road?: number
  prefix?: 'cycleway' | 'sidewalk'
}

/** The parts of a `traffic_sign` value that have an image: `DE:239,1022-10` → `DE:239`, `DE:1022-10` */
export function signParts(value: string): string[] {
  const parts: string[] = []
  // a value may hold signs of a country one after another (`DE:239,1022-10;DE:240`): the country carries over
  let country: string | undefined
  for (const group of value.split(';')) {
    for (const raw of group.split(',')) {
      const part = raw.trim().replace(/\[.*\]$/, '')
      if (part === '' || part === 'none' || part === 'no') continue
      const colon = part.indexOf(':')
      if (colon !== -1) {
        country = part.slice(0, colon)
        parts.push(part)
      } else if (country !== undefined) {
        parts.push(`${country}:${part}`)
      }
    }
  }
  return parts
}

/** The rotation of a sign on a segment going `east`, `north`: its base along the line, never upside down */
export function signRotation(east: number, north: number) {
  const bearing = (Math.atan2(east, north) * 180) / Math.PI
  let rotate = bearing - 90
  while (rotate > 90) rotate -= 180
  while (rotate <= -90) rotate += 180
  return Math.round(rotate * 10) / 10 + 0
}

/**
 * Where the sign of a part stands: halfway along the way, on the line, and its rotation along the line there. For a road
 * side also whether that side (left of the way's direction for `left`) is the top of the turned image: the layer moves
 * the image in screen pixels to that side, so it stays beside the side line, which is offset in pixels too (Tobias,
 * 2026-12-02: a fixed distance on the ground left it far from the line at zoom 20). Undefined for a line without length.
 */
export function signPoint(
  coordinates: readonly [number, number][],
  side: Side,
): { at: [number, number]; rotate: number; above?: boolean } | undefined {
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1]!
    const b = coordinates[i]!
    const scale = Math.cos((a[1] * Math.PI) / 180)
    const length = Math.hypot((b[0] - a[0]) * scale, b[1] - a[1])
    lengths.push(length)
    total += length
  }
  if (total === 0) return undefined
  let rest = total / 2
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!
    if (rest > length && i < lengths.length - 1) {
      rest -= length
      continue
    }
    const a = coordinates[i]!
    const b = coordinates[i + 1]!
    const t = length === 0 ? 0 : rest / length
    const lon = a[0] + (b[0] - a[0]) * t
    const lat = a[1] + (b[1] - a[1]) * t
    const scale = Math.cos((lat * Math.PI) / 180)
    const east = (b[0] - a[0]) * scale
    const north = b[1] - a[1]
    const rotate = signRotation(east, north)
    if (side === 'self') return { at: [lon, lat], rotate }
    // the image's x axis runs along the way unless the rotation turned it round to keep it upright; its top is then the
    // left of the way
    const bearing = (Math.atan2(east, north) * 180) / Math.PI
    const apart = (((bearing - 90 - rotate) % 360) + 360) % 360
    const turned = apart > 90 && apart < 270
    return { at: [lon, lat], rotate, above: (side === 'left') !== turned }
  }
  return undefined
}

/** The casing of a road as iD's style draws it (the style package caches by class list) */
function roadCasing(tags: BikeWay['tags']) {
  const defined: Record<string, string> = {}
  for (const [key, value] of Object.entries(tags)) if (value !== undefined) defined[key] = value
  return resolveWayStyle(tagClasses(defined), 'line').casing
}

export type BikeFeature = Feature<LineString, BikeProperties> | Feature<Point, SignProperties>

/**
 * The features of one way: one line per part with infrastructure, one per road side mapped as a way of its own, and a
 * point for each part that has a traffic sign
 */
export function bikeWayFeatures(way: BikeWay): BikeFeature[] {
  if (way.tags[HIGHWAY] === undefined || way.coordinates.length < 2) return []
  // the processing reads and changes its input: it gets a copy, the graph's tags stay as they are
  const tags: OsmTags = { ...way.tags }
  const out: BikeFeature[] = []
  for (const result of processBikelanes(tags)) {
    const side = result._side
    const prefix =
      result._prefix === 'sidewalk' || result._prefix === 'cycleway' ? result._prefix : undefined
    let props: BikeProperties | undefined
    if (result.category === 'separate_geometry' && side !== 'self') {
      props = { kind: 'separate', wayId: way.id, side }
    } else if (result._infrastructureExists) {
      const group = groupOf(result.category)
      if (group === undefined) continue
      props = {
        kind: 'infra',
        wayId: way.id,
        side,
        category: result.category,
        group: group.id,
        colour: group.colour,
        dashed: group.dashed,
      }
      const sidepath = SIDEPATH[subcategoryOf(result.category) ?? '']
      if (sidepath !== undefined) props.sidepath = sidepath
      if (result.traffic_sign && signParts(result.traffic_sign).length > 0)
        props.sign = result.traffic_sign
      if (result.lifecycle) props.lifecycle = result.lifecycle
      const dir = ridingDirection(result)
      if (dir !== undefined) props.dir = dir
    }
    if (props === undefined) continue
    if (prefix !== undefined && side !== 'self') props.prefix = prefix
    if (side !== 'self') {
      const casing = roadCasing(way.tags)
      props.road = casing.width
      props.roadLow = casing.widthLow
    }
    out.push({
      type: 'Feature',
      properties: props,
      geometry: { type: 'LineString', coordinates: way.coordinates },
    })
    const point = props.sign === undefined ? undefined : signPoint(way.coordinates, side)
    if (point !== undefined && props.sign !== undefined) {
      out.push({
        type: 'Feature',
        properties: {
          kind: 'sign',
          wayId: way.id,
          side,
          sign: props.sign,
          rotate: point.rotate,
          ...(point.above === undefined ? {} : { above: point.above }),
          ...(props.road === undefined ? {} : { road: props.road }),
          ...(props.prefix === undefined ? {} : { prefix: props.prefix }),
        },
        geometry: { type: 'Point', coordinates: point.at },
      })
    }
  }
  return out
}

/** What TILDA gives for these tags, as `side:category` in its order (for the fixture script and the tests) */
export function tildaCategories(tags: Readonly<Record<string, string>>): string[] {
  return processBikelanes({ ...tags }).map((result) => `${result._side}:${result.category}`)
}
