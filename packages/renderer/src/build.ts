/**
 * Turns OSM entities into GeoJSON features that carry their resolved iD style as plain
 * properties. Classification runs once per entity in JavaScript, so MapLibre's style
 * expressions stay trivial (`['get', 'sc']`) and forks can change the look in one place.
 */
import type { FilterSet, FilterState, Geometry } from '@osm-editor-kit/maid-filters'
import { levelsOf, onEveryLevel } from '@osm-editor-kit/maid-levels'
import type { OsmNode, OsmRelation, OsmWay } from '@osm-editor-kit/maid-model'
import type { LonLat, Presets } from '@osm-editor-kit/maid-presets'
import {
  hasInterestingTags,
  isArea,
  lensColour,
  lensFill,
  lensStyle,
  scaleAlpha,
  resolveWayStyle,
  streetAreaLook,
  tagClasses,
  wayLayer,
  type Lens,
  type LensGeometry,
  type LensMark,
  type LensStyle,
  type Tags,
} from '@osm-editor-kit/maid-style'
import type { Feature, LineString, MultiPolygon, Point, Polygon, Position } from 'geojson'
import { addressLabel, isAddressTags } from './address'
import type { MergeResult, OsmData } from './data'
import { isLightGlyph, isTravelled, needsRidingTag, ridingOf, sidedOf } from './direction'
import { editKindOf, type EditKind } from './edits'
import type { GlyphKind } from './glyph'
import { mapLabelOf } from './label'
import { addViewfields, type ConeProps, hasDirectionTags } from './viewfield'

export type SourceName = 'areas' | 'lines' | 'points' | 'vertices'
export type FeatureBatch = Record<SourceName, Feature[]>

/** Short property names keep the payload to MapLibre's worker small. See layers.ts for their use. */
export type LineProps = {
  id: string
  /** stacking band: -1 below ground, 0, 1 above */
  b: -1 | 0 | 1
  /** sort key inside a band */
  z: number
  /** stroke colour, width, width at low zoom, dash key */
  sc?: string
  sw: number
  swl: number
  sd?: string
  /** casing colour, width, width at low zoom, dash key */
  cc?: string
  cw: number
  cwl: number
  cd?: string
  /** shadow (hover and selection halo) width */
  hw: number
  hwl: number
  /** the label text (label.ts: the name, else the ref or network and ref), only when there is one */
  name?: string
  /** the riding-direction glyph the line always shows (direction.ts ridingOf), only when it has one */
  ow?: GlyphKind
  /** 1 on a line that traffic uses (direction.ts isTravelled): two-way, it shows `both` on hover and selection */
  tr?: 1
  /** 1 on a way that should tag its riding direction and does not (needsRidingTag): amber in a line-focused editor */
  mo?: 1
  /** 1 for the light glyph (white parts, dark edge) on dark lines, as iD's white and grey arrows */
  lt?: 1
  /** the glyph's opacity under a lens that dims the line (restyleLine), only when it is not 1 */
  ao?: number
  /** the sign a lens puts on the line (style lens.ts LensMark), only when it has one */
  mk?: LensMark['icon']
  /** length of the whole way in metres, rounded: the spaced glyphs leave a short line to the one in its middle */
  len?: number
  /** side marker kind (a key of SIDE_KINDS), only on sided lines */
  side?: string
  /** what an edit changed (edits.ts), only on an edited line: the edits highlight colours it */
  ed?: EditKind
  /** 1 for a feature a filter makes read-only: drawn faint, not picked (layers.ts READ_ONLY_OPACITY, pick.ts) */
  ro?: 1
  /** the floors it is on (markLevels), only when it has levels */
  lv?: string
  /** 1 for a building outline without a level, which stands on every level (levels onEveryLevel) */
  al?: 1
  /** The lowest and the highest of those levels, for the levels shown next to the edited one (layers.ts LEVEL_DIM) */
  lo?: number
  hi?: number
}

export type AreaProps = {
  id: string
  sc?: string
  sw: number
  sd?: string
  /** fill colour with iD's alpha, for full fill */
  fc?: string
  /** the same colour without alpha, for the partial-fill band (the layer sets the opacity) */
  fo?: string
  /** width of the partial-fill band in px at full size, before clamping to the area's size */
  fw: number
  /** side marker kind of a closed barrier or coastline ring (layers: area-sided), only then */
  side?: string
  /** rough inner radius of the area in metres: 2 * area / perimeter */
  r: number
  hw: number
  /** the label text (label.ts), only when there is one */
  name?: string
  /** what an edit changed (edits.ts), only on an edited area */
  ed?: EditKind
  /** 1 for a feature a filter makes read-only: drawn faint, not picked (layers.ts READ_ONLY_OPACITY, pick.ts) */
  ro?: 1
  /** the floors it is on (markLevels), only when it has levels */
  lv?: string
  /** 1 for a building outline without a level, which stands on every level (levels onEveryLevel) */
  al?: 1
  /** The lowest and the highest of those levels, for the levels shown next to the edited one (layers.ts LEVEL_DIM) */
  lo?: number
  hi?: number
}

/** `addr`: the text of an address node (iD draws it on a plaque, not as a pin; '' for an address without number or name) */
export type PointProps = {
  id: string
  icon?: string
  name?: string
  addr?: string
  ed?: EditKind
  /** 1 for a feature a filter makes read-only: drawn faint, not picked (layers.ts READ_ONLY_OPACITY, pick.ts) */
  ro?: 1
  /** the floors it is on (markLevels), only when it has levels */
  lv?: string
  /** 1 for a building outline without a level, which stands on every level (levels onEveryLevel) */
  al?: 1
  /** The lowest and the highest of those levels, for the levels shown next to the edited one (layers.ts LEVEL_DIM) */
  lo?: number
  hi?: number
} & ConeProps
export type VertexProps = {
  id: string
  t: 0 | 1
  s: 0 | 1
  icon?: string
  ed?: EditKind
  /** 1 for a feature a filter makes read-only: drawn faint, not picked (layers.ts READ_ONLY_OPACITY, pick.ts) */
  ro?: 1
  /** the floors it is on (markLevels), only when it has levels */
  lv?: string
  /** 1 for a building outline without a level, which stands on every level (levels onEveryLevel) */
  al?: 1
  /** The lowest and the highest of those levels, for the levels shown next to the edited one (layers.ts LEVEL_DIM) */
  lo?: number
  hi?: number
} & ConeProps

const HIGHWAY_STACK: Record<string, number> = {
  motorway: 0, motorway_link: 1, trunk: 2, trunk_link: 3, primary: 4, primary_link: 5,
  secondary: 6, tertiary: 7, unclassified: 8, residential: 9, service: 10, busway: 11, footway: 12,
} // prettier-ignore

/** Dash patterns are registered here so the layer expressions can list them. */
export const dashPatterns = new Map<string, number[]>()
function dashKey(dash: number[] | undefined, width: number) {
  if (!dash || width <= 0) return undefined
  // CSS dashes are in px, MapLibre's are in multiples of the line width
  const scaled = dash.map((d) => Math.round((d / width) * 100) / 100)
  const key = scaled.join(' ')
  if (!dashPatterns.has(key)) dashPatterns.set(key, scaled)
  return key
}

const DEG = Math.PI / 180
/** Signed area in m² (positive = counter-clockwise) and perimeter in m, on a local flat projection */
/** The length of a line in metres, on a sphere of the Web Mercator radius (good to a fraction of a per cent here) */
function lineMetres(coords: Position[]) {
  let sum = 0
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1]!
    const [lon2, lat2] = coords[i]!
    const k = Math.PI / 180
    const x = (lon2! - lon1!) * k * Math.cos(((lat1! + lat2!) / 2) * k)
    const y = (lat2! - lat1!) * k
    sum += Math.hypot(x, y) * 6378137
  }
  return sum
}

function ringMetrics(ring: Position[]) {
  const kx = 111320 * Math.cos(ring[0]![1]! * DEG)
  const ky = 110540
  let area = 0
  let perimeter = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const x1 = ring[i]![0]! * kx
    const y1 = ring[i]![1]! * ky
    const x2 = ring[i + 1]![0]! * kx
    const y2 = ring[i + 1]![1]! * ky
    area += x1 * y2 - x2 * y1
    perimeter += Math.hypot(x2 - x1, y2 - y1)
  }
  return { area: area / 2, perimeter }
}

/** A node's position as a GeoJSON coordinate. A new array, so features never share the entity's. */
export function coordinateOf(node: OsmNode | undefined) {
  const loc = node?.loc
  return loc ? [loc[0], loc[1]] : undefined
}

function wayCoords(data: OsmData, way: OsmWay) {
  const coords: Position[] = []
  for (const id of way.nodes) {
    const coord = coordinateOf(data.node(id))
    if (coord) coords.push(coord)
  }
  return coords
}

/**
 * A lens restyles a feature by rewriting the properties the layers already read (sc, sw, swl, sd,
 * fc, fo). Only what the lens sets is written, and layers.ts does not change, so without a lens
 * nothing here runs.
 */
function restyleLine(feature: Feature<LineString, LineProps>, style: LensStyle | undefined) {
  if (!style) return feature
  const p = feature.properties
  if (style.width !== undefined) {
    p.sw = style.width
    p.swl = style.width
  }
  const sc = lensColour(style, p.sc)
  if (sc !== undefined) p.sc = sc
  // the casing keeps its own colour under a rule colour, but fades with a dimmed line
  if (style.color === undefined) {
    const cc = lensColour(style, p.cc)
    if (cc !== undefined) p.cc = cc
    // the glyphs fade with the line (layers.ts line-oneway: `ao` is their opacity)
    if (style.opacity !== undefined) p.ao = style.opacity
  }
  if (style.dash !== undefined) {
    const sd = dashKey(style.dash, p.sw)
    if (sd) p.sd = sd
    else delete p.sd
  }
  // the halo reaches over what the lens draws beside the line (the bicycle lens's road sides)
  if (style.halo) {
    p.hw += 2 * style.halo
    p.hwl += 2 * style.halo
  }
  if (style.mark) p.mk = style.mark
  return feature
}

function restyleArea(
  feature: Feature<Polygon | MultiPolygon, AreaProps>,
  style: LensStyle | undefined,
) {
  if (!style) return feature
  const p = feature.properties
  if (style.width !== undefined) p.sw = style.width
  const sc = lensColour(style, p.sc)
  if (sc !== undefined) p.sc = sc
  if (style.dash !== undefined) {
    const sd = dashKey(style.dash, p.sw)
    if (sd) p.sd = sd
    else delete p.sd
  }
  const fc = lensFill(style, p.fc)
  if (fc !== undefined) p.fc = fc
  const fo = lensColour(style, p.fo)
  if (fo !== undefined) p.fo = fo
  return feature
}

/**
 * The look of a feature a filter makes read-only (`ro`): a thin dashed line in one neutral grey on a dark halo, the
 * same for every lens and every kind of feature, so "locked" never reads as a category. Areas lose their fill and keep
 * the dashed outline. The colours and the dash are the same everywhere (Tobias 2026-12-01: one colour for all lenses).
 * Written after the lens, so a lens cannot colour a locked feature.
 */
export const LOCKED_STROKE = '#d3d7de'
export const LOCKED_HALO = 'rgba(32, 36, 44, 0.6)'
const LOCKED_WIDTH = 1.5
const LOCKED_HALO_WIDTH = 4
export const LOCKED_DASH = dashKey([4, 3], LOCKED_WIDTH)

function lockLine(feature: Feature<LineString, LineProps>) {
  const p = feature.properties
  if (!p.ro) return feature
  p.sc = LOCKED_STROKE
  p.sw = LOCKED_WIDTH
  p.swl = LOCKED_WIDTH
  if (LOCKED_DASH) p.sd = LOCKED_DASH
  p.cc = LOCKED_HALO
  p.cw = LOCKED_HALO_WIDTH
  p.cwl = LOCKED_HALO_WIDTH
  delete p.cd
  delete p.mk
  // the riding-direction glyphs stay, faint (layers.ts line-oneway reads `ao`)
  p.ao = 0.5
  return feature
}

function lockArea(feature: Feature<Polygon | MultiPolygon, AreaProps>) {
  const p = feature.properties
  if (!p.ro) return feature
  p.sc = LOCKED_STROKE
  p.sw = LOCKED_WIDTH
  if (LOCKED_DASH) p.sd = LOCKED_DASH
  delete p.fc
  delete p.fo
  return feature
}

function lineFeature(
  id: string,
  coords: Position[],
  tags: Tags,
  classes: string[],
): Feature<LineString, LineProps> {
  const style = resolveWayStyle(classes, 'line')
  const layer = wayLayer(tags)
  const props: LineProps = {
    id,
    b: layer < 0 ? -1 : layer > 0 ? 1 : 0,
    // iD draws lower `layer` values first and, within one, minor roads first
    z: layer * 20 + (tags.highway ? 13 - (HIGHWAY_STACK[tags.highway] ?? 13) : 0),
    sw: style.stroke.width,
    swl: style.stroke.widthLow,
    cw: style.casing.width,
    cwl: style.casing.widthLow,
    hw: style.shadow.width,
    hwl: style.shadow.widthLow,
  }
  if (style.stroke.color) props.sc = style.stroke.color
  if (style.casing.color) props.cc = style.casing.color
  const sd = dashKey(style.stroke.dash, style.stroke.width)
  if (sd) props.sd = sd
  const cd = dashKey(style.casing.dash, style.casing.width)
  if (cd) props.cd = cd
  const label = mapLabelOf(tags)
  if (label) props.name = label
  const ow = ridingOf(tags)
  if (ow) props.ow = ow
  if (isTravelled(tags)) props.tr = 1
  if (!ow && needsRidingTag(tags)) props.mo = 1
  if (isLightGlyph(tags)) props.lt = 1
  props.len = Math.round(lineMetres(coords))
  const side = sidedOf(tags)
  if (side) props.side = side
  markLevels(props, floorsOf(tags), tags)
  return {
    type: 'Feature',
    id,
    properties: props,
    geometry: { type: 'LineString', coordinates: coords },
  }
}

/**
 * The outline of an untagged member way of a multipolygon that is not complete yet. iD draws such a member
 * as an edge of its area ('relation area' lines, svg/lines.js), so this takes the stroke that the area's
 * outline has (areaFeature): the line's stroke for a barrier, else the area's. An area has no casing and
 * its hover halo is its shadow, so neither is set here. The feature is the way itself, so it is picked as the way.
 */
function partialFeature(
  id: string,
  coords: Position[],
  tags: Tags,
): Feature<LineString, LineProps> {
  const classes = tagClasses(tags)
  const area = resolveWayStyle(classes, 'area')
  const barrier = tags.barrier && tags.barrier !== 'no'
  const stroke = barrier ? resolveWayStyle(classes, 'line').stroke : area.stroke
  const layer = wayLayer(tags)
  const props: LineProps = {
    id,
    b: layer < 0 ? -1 : layer > 0 ? 1 : 0,
    z: layer * 20,
    sw: stroke.width,
    swl: stroke.widthLow,
    cw: 0,
    cwl: 0,
    hw: area.shadow.width,
    hwl: area.shadow.widthLow,
  }
  const street = barrier ? undefined : streetAreaLook(tags)
  if (street) props.sc = street.stroke
  else if (stroke.color) props.sc = stroke.color
  const sd = dashKey(stroke.dash, stroke.width)
  if (sd) props.sd = sd
  // the length the spaced glyphs ask for (layers.ts longEnough): without it a long outline had its middle glyph alone.
  // No `tr`: an area's outline is not travelled, it shows its drawing direction only.
  props.len = Math.round(lineMetres(coords))
  markLevels(props, floorsOf(tags), tags)
  return {
    type: 'Feature',
    id,
    properties: props,
    geometry: { type: 'LineString', coordinates: coords },
  }
}

/** MapLibre offsets lines to the left of their direction; counter-clockwise rings put the inside on the left. */
function orient(ring: Position[], counterClockwise: boolean) {
  const { area } = ringMetrics(ring)
  return area > 0 === counterClockwise ? ring : ring.slice().reverse()
}

function areaFeature(
  id: string,
  polygons: Position[][][],
  tags: Tags,
  classes: string[],
): Feature<Polygon | MultiPolygon, AreaProps> {
  // closed ways with a barrier are outlined like the barrier line (iD: overrideGeometry)
  const outline = tags.barrier && tags.barrier !== 'no' ? 'line' : 'area'
  const style = resolveWayStyle(classes, 'area')
  const stroke = outline === 'line' ? resolveWayStyle(classes, 'line').stroke : style.stroke
  // iD draws side markers on a closed barrier (it is a line there) and on a coastline ring. Those
  // markers follow the way's own direction, so such a ring keeps its node order.
  const side = sidedOf(tags)
  const sided = side !== undefined && (outline === 'line' || side === 'coastline')
  let area = 0
  let perimeter = 0
  const oriented = polygons.map((rings) =>
    rings.map((ring, i) => {
      const m = ringMetrics(ring)
      area += i === 0 ? Math.abs(m.area) : -Math.abs(m.area)
      perimeter += m.perimeter
      return sided ? ring : orient(ring, i === 0)
    }),
  )
  const props: AreaProps = {
    id,
    sw: stroke.width,
    // iD strokes the clipped fill path 60px wide (css/70_fills.css), which shows as a band half as wide
    fw: classes.includes('building_part')
      ? 20
      : classes.includes('indoor')
        ? 10
        : classes.includes('amenity-parking_space')
          ? 15
          : 30,
    r: perimeter > 0 ? Math.round(((2 * area) / perimeter) * 100) / 100 : 0,
    hw: style.shadow.width,
  }
  if (stroke.color) props.sc = stroke.color
  const sd = dashKey(stroke.dash, stroke.width)
  if (sd) props.sd = sd
  // street space mapped as an area: Maid's own outline and fill, as a building's (iD has no look for it)
  const street = outline === 'area' ? streetAreaLook(tags) : undefined
  if (street) props.sc = street.stroke
  const fill = street?.fill ?? style.fill
  if (fill) {
    props.fc = fill
    props.fo = fill.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)')
  }
  const label = mapLabelOf(tags)
  if (label) props.name = label
  if (sided) props.side = side
  markLevels(props, floorsOf(tags), tags)
  const geometry: Polygon | MultiPolygon =
    oriented.length === 1
      ? { type: 'Polygon', coordinates: oriented[0]! }
      : { type: 'MultiPolygon', coordinates: oriented }
  return { type: 'Feature', id, properties: props, geometry }
}

/** Joins member ways into closed rings. Returns undefined if a member is missing or rings do not close. */
function assembleRings(data: OsmData, wayIds: string[]) {
  const segments: Position[][] = []
  for (const id of wayIds) {
    const way = data.way(id)
    if (!way) return undefined
    const coords = wayCoords(data, way)
    if (coords.length < 2) return undefined
    segments.push(coords)
  }
  const same = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1]
  const rings: Position[][] = []
  while (segments.length > 0) {
    let ring = segments.pop()!
    while (!same(ring[0]!, ring[ring.length - 1]!)) {
      const end = ring[ring.length - 1]!
      const i = segments.findIndex((s) => same(s[0]!, end) || same(s[s.length - 1]!, end))
      if (i < 0) return undefined
      const next = segments.splice(i, 1)[0]!
      ring = ring.concat((same(next[0]!, end) ? next : next.slice().reverse()).slice(1))
    }
    if (ring.length >= 4) rings.push(ring)
  }
  return rings
}

function pointInRing(point: Position, ring: Position[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]!
    const yi = ring[i]![1]!
    const xj = ring[j]![0]!
    const yj = ring[j]![1]!
    if (
      yi > point[1]! !== yj > point[1]! &&
      point[0]! < ((xj - xi) * (point[1]! - yi)) / (yj - yi) + xi
    )
      inside = !inside
  }
  return inside
}

function multipolygon(data: OsmData, relation: OsmRelation) {
  const outerIds = relation.members
    .filter((m) => m.type === 'way' && m.role !== 'inner')
    .map((m) => m.id)
  const innerIds = relation.members
    .filter((m) => m.type === 'way' && m.role === 'inner')
    .map((m) => m.id)
  const outers = assembleRings(data, outerIds)
  const inners = assembleRings(data, innerIds)
  if (!outers || !inners || outers.length === 0) return undefined
  const polygons = outers.map((outer) => [outer])
  for (const inner of inners) {
    const host = polygons.find((p) => pointInRing(inner[0]!, p[0]!))
    if (host) host.push(inner)
  }
  return polygons
}

/**
 * The tags an incomplete multipolygon's outline is styled with: its own, or (old style, as build() takes
 * a complete one) those of a member way that has tags of its own. No tags while none has arrived.
 */
function outlineTags(data: OsmData, relation: OsmRelation): Tags {
  if (!Object.keys(relation.tags).every((k) => k === 'type')) return relation.tags
  for (const m of relation.members) {
    if (m.type !== 'way' || m.role === 'inner') continue
    const way = data.way(m.id)
    if (way && hasInterestingTags(way.tags)) return way.tags
  }
  return {}
}

/**
 * iD hides boundaries by default (renderer/features.js, rule `boundaries`). Only for a builder without filters (the
 * benchmark's bare builder); with filters, the `boundaries` filter decides, also for the untagged ways of boundary
 * relations.
 */
function isHiddenBoundary(t: Tags) {
  return (
    !!t.boundary &&
    !(t.highway || t.waterway || t.railway || t.landuse || t.natural || t.building || t.power)
  )
}

/** Sets the `ed` property of a feature (or of its props) when the entity was edited: the edits highlight reads it */
function markEdit(
  target: { properties: { ed?: EditKind } } | { ed?: EditKind },
  ed: EditKind | undefined,
) {
  if (!ed) return
  if ('properties' in target) target.properties.ed = ed
  else target.ed = ed
}

/**
 * The opacity of a feature a filter makes read-only, times its own: faint, so it reads as context, but still clear on
 * aerial imagery (a quarter was too little there, Tobias 2026-11-12). layers.ts multiplies every opacity of the data by
 * it where `ro` is set.
 */
export const READ_ONLY_OPACITY = 0.5

/**
 * Sets the `ro` property of a feature (or of its props) that a filter makes read-only. The band along an area's edge
 * has one opacity for the whole layer (`line-layer-opacity`), so its colour is faded here instead.
 */
function markReadOnly(
  target: { properties: { ro?: 1; fo?: string } } | { ro?: 1 },
  readOnly: boolean,
) {
  if (!readOnly) return
  if (!('properties' in target)) {
    target.ro = 1
    return
  }
  const p = target.properties
  p.ro = 1
  if (p.fo !== undefined) p.fo = scaleAlpha(p.fo, READ_ONLY_OPACITY)
}

const NO_FLOORS: readonly number[] = []
/** The keys levels.ts reads. An entity with none of them is never parsed and gets no floors. */
const LEVEL_KEYS = ['level', 'repeat_on', 'min_level', 'max_level'] as const

/** The floors an entity's tags give (levels.ts), checking the keys first so most entities allocate nothing */
function floorsOf(tags: Tags): readonly number[] {
  for (const key of LEVEL_KEYS) if (tags[key] !== undefined) return levelsOf(tags).levels
  return NO_FLOORS
}

/**
 * Sets `lv` for layers.ts LEVEL_DIM: ';-1;0;', so a layer tests ';<level>;' with one `index-of`. Without floors
 * there is no `lv` at all, and such a feature is dimmed as one without a level, unless it is a building outline
 * (`al`), which stands on every level. join writes numbers as String() does.
 */
function markLevels(
  props: { lv?: string; lo?: number; hi?: number; al?: 1 },
  floors: readonly number[],
  tags?: Tags,
) {
  if (floors.length === 0) {
    if (tags && onEveryLevel(tags)) props.al = 1
    return
  }
  props.lv = `;${floors.join(';')};`
  props.lo = floors[0]
  props.hi = floors[floors.length - 1]
}

export class FeatureBuilder {
  /** Features left out on purpose, by reason */
  hidden: Record<string, number> = {}

  /** Entities that have a feature, so later merges do not build them twice */
  private built = new Set<string>()
  /** Multipolygons whose members were not all loaded yet */
  private pendingRelations = new Set<string>()
  /** Features that left the map since the last `takeRemoved`: the outline of a member that is now drawn by its area */
  private leaving: [SourceName, string][] = []
  private vertexState = new Map<string, string>()

  /**
   * Which objects are editable, read-only or hidden. Hidden ones get no feature at all, so they
   * cannot be drawn, hit or snapped to. Without filters everything is editable.
   */
  filters?: FilterSet
  /** What the filters said about an entity that is not plainly editable */
  private states = new Map<string, FilterState>()
  /**
   * Read-only entities opened for editing once (engine.unlockOnce): built as editable until the engine locks them
   * again. Kept over a reset, which builds everything again with them open.
   */
  readonly unlocked = new Set<string>()

  /**
   * The lens the features are styled with (engine.setLens). Without one the builder does exactly
   * what it did before. A feature the lens hides gets the 'hidden' state, like a filter's, so its
   * junction vertices are left out too.
   */
  lens?: Lens

  private lensOf(tags: Tags, geometry: LensGeometry) {
    return this.lens ? lensStyle(this.lens, tags, geometry) : undefined
  }

  constructor(
    private data: OsmData,
    /** Without presets nothing has an icon; the engine sets them when they arrive (see `Engine.fillInPresets`) */
    public presets?: Presets,
  ) {}

  /** What an edit changed about the entity (edits.ts), for the `ed` property. Undefined when it is as it was loaded. */
  private editOf(id: string): EditKind | undefined {
    return editKindOf(this.data.history.staging.graph, id)
  }

  /** Forgets everything that was built, for building all features again (after a filter changed) */
  reset() {
    this.hidden = {}
    this.built.clear()
    this.pendingRelations.clear()
    this.leaving = []
    this.vertexState.clear()
    this.states.clear()
    this.lockedVertices.clear()
  }

  /**
   * The features that left the map since the last call, as [source, id]. The caller removes them from
   * MapLibre: an outline of a member way that its multipolygon's area now draws (build). Call after each build.
   */
  takeRemoved(): [SourceName, string][] {
    const out = this.leaving
    this.leaving = []
    return out
  }

  /** True if the entity has a feature that may be looked at but not changed */
  isReadOnly(id: string) {
    return this.states.get(id) === 'readonly'
  }

  /**
   * True if the feature is read-only all the way: drawn faint and not picked. A way, point or relation when it is
   * read-only; a vertex only when every way it is drawn with is (a corner shared with an editable road stays pickable,
   * though it is read-only and cannot be dragged).
   */
  isLocked(id: string) {
    if (this.states.get(id) !== 'readonly') return false
    return id[0] !== 'n' || !this.data.nodeWays.has(id) || this.lockedVertices.has(id)
  }

  /** Vertices whose drawn ways are all read-only (isVertexFiltered) */
  private lockedVertices = new Set<string>()

  /**
   * Asks the filters about an entity and remembers the answer. Returns true if it is hidden;
   * `count` adds it to the hidden counter of its filter (once per entity).
   */
  private isFiltered(id: string, tags: Tags, geometry: Geometry, count: boolean) {
    const { filters } = this
    if (!filters) return false
    // the relations' tags only when the way's own tags leave the decision to them (a function, called then)
    const filter = filters.filterOf(
      tags,
      geometry,
      id[0] === 'w' && this.data.wayRelations.has(id) ? () => this.parentTags(id) : undefined,
    )
    // the filter of a set carries its current state
    let state = filter?.state ?? 'editable'
    if (state === 'readonly' && this.unlocked.has(id)) state = 'editable'
    if (state === 'editable') this.states.delete(id)
    else this.states.set(id, state)
    if (state !== 'hidden') return false
    if (count && filter) this.hidden[filter.id] = (this.hidden[filter.id] ?? 0) + 1
    return true
  }

  /**
   * The tags of the relations a way is a member of, for the filters: as in iD, a way that no filter takes on its own
   * tags goes with its relation (a way of boundary relations only is a boundary). Undefined for anything else.
   */
  parentTags(id: string): Tags[] | undefined {
    if (id[0] !== 'w') return undefined
    const relationIds = this.data.wayRelations.get(id)
    if (relationIds === undefined) return undefined
    const tags: Tags[] = []
    for (const relationId of relationIds) {
      const relation = this.data.relation(relationId)
      if (relation) tags.push(relation.tags)
    }
    return tags
  }

  /**
   * A vertex goes with its ways: hidden when all of them are, read-only when one of them is.
   * Returns true if it is hidden.
   */
  private isVertexFiltered(id: string) {
    if (!this.filters) return false
    let visible = false
    let readOnly = false
    let editable = false
    for (const wayId of this.data.nodeWays.get(id) ?? []) {
      const state = this.states.get(wayId)
      if (state !== 'hidden') visible = true
      if (state === 'readonly') readOnly = true
      if (state === undefined) editable = true
      // a node of a way opened once (unlocked) is open with it, also where it joins a read-only road: it can be moved
      if (this.unlocked.has(wayId)) {
        readOnly = false
        break
      }
    }
    if (visible && readOnly) this.states.set(id, 'readonly')
    else this.states.delete(id)
    if (visible && readOnly && !editable) this.lockedVertices.add(id)
    else this.lockedVertices.delete(id)
    return !visible
  }

  /** The feature of one way, or undefined if it is not drawn on its own. Also used when a node moves. */
  buildWay(way: OsmWay): { source: 'areas' | 'lines'; feature: Feature } | undefined {
    const { data } = this
    const id = way.id
    const coords = wayCoords(data, way)
    if (coords.length < 2) return undefined
    const tags = way.tags
    const closed = way.nodes.length > 2 && way.nodes[0] === way.nodes[way.nodes.length - 1]
    const first = !this.built.has(id)
    this.built.add(id)
    if (!this.filters && isHiddenBoundary(tags)) {
      if (first) this.hidden.boundaries = (this.hidden.boundaries ?? 0) + 1
      return undefined
    }
    const area = isArea(way.tags, closed) && coords.length >= 4
    if (this.isFiltered(id, tags, area ? 'area' : 'line', first)) return undefined
    const lens = this.lensOf(tags, area ? 'area' : 'line')
    if (lens?.hidden) {
      this.states.set(id, 'hidden')
      return undefined
    }
    if (area) {
      const feature = areaFeature(id, [[coords]], tags, tagClasses(tags))
      markEdit(feature, this.editOf(id))
      markReadOnly(feature, this.isLocked(id))
      return { source: 'areas', feature: lockArea(restyleArea(feature, lens)) }
    }
    // an untagged member of a multipolygon is drawn by the relation's area; while the relation is
    // incomplete, the loaded members are drawn as its outline instead (partialOutline)
    if (!hasInterestingTags(tags) && data.wayMultipolygons.has(id)) {
      const owner = this.waitingOwner(id)
      return owner === undefined ? undefined : this.partialOutline(id, coords, owner)
    }
    const feature = lineFeature(id, coords, tags, tagClasses(tags))
    markEdit(feature, this.editOf(id))
    markReadOnly(feature, this.isLocked(id))
    return { source: 'lines', feature: lockLine(restyleLine(feature, lens)) }
  }

  /**
   * The point feature of a standalone node, or undefined if it has no tags worth showing.
   * A node that was added here (negative id) is always drawn: it has no tags until its type is chosen.
   */
  buildPoint(node: OsmNode): Feature | undefined {
    if (!hasInterestingTags(node.tags) && !node.id.startsWith('n-')) return undefined
    // points have no colour in the layers, so a lens can only hide them
    if (this.lensOf(node.tags, 'point')?.hidden) return undefined
    const coordinates = coordinateOf(node)
    if (!coordinates) return undefined
    const id = node.id
    const first = !this.built.has(id)
    this.built.add(id)
    if (this.isFiltered(id, node.tags, 'point', first)) return undefined
    const props: PointProps = { id }
    markEdit(props, this.editOf(id))
    markReadOnly(props, this.isLocked(id))
    markLevels(props, floorsOf(node.tags))
    if (hasDirectionTags(node.tags)) addViewfields(props, node, this.data.history.staging.graph)
    if (isAddressTags(node.tags)) props.addr = addressLabel(node.tags)
    else {
      // a point's extent is the point itself, so its location is the one the presets are matched at
      const loc: LonLat = [coordinates[0]!, coordinates[1]!]
      const icon =
        this.presets?.match(node.tags, 'point', loc).icon ??
        this.presets?.match(node.tags, 'vertex', loc).icon
      if (icon) props.icon = icon
      const label = mapLabelOf(node.tags)
      if (label) props.name = label
    }
    return { type: 'Feature', id, properties: props, geometry: { type: 'Point', coordinates } }
  }

  /**
   * The floors of a vertex: its own, else the union of its ways' floors (engine.levelsOfEntity: a corner of a room
   * is on the room's floor). Sorted, so the same ways always give the same `lv`.
   */
  private floorsOfVertex(node: OsmNode): readonly number[] {
    const own = floorsOf(node.tags)
    if (own.length > 0) return own
    let union: Set<number> | undefined
    for (const wayId of this.data.nodeWays.get(node.id) ?? []) {
      const way = this.data.way(wayId)
      if (!way) continue
      for (const floor of floorsOf(way.tags)) {
        union ??= new Set()
        union.add(floor)
      }
    }
    return union ? [...union].sort((a, b) => a - b) : NO_FLOORS
  }

  /** Re-reads a vertex's tags (tagged or not) and returns its feature, if it has one */
  refreshVertex(node: OsmNode) {
    const shared = isJunction(this.data, node.id)
    const tagged = hasInterestingTags(node.tags)
    if (
      (!tagged && !shared && !this.data.endpoints.has(node.id)) ||
      this.isVertexFiltered(node.id)
    ) {
      this.vertexState.delete(node.id)
      return undefined
    }
    this.vertexState.set(node.id, `${tagged ? 1 : 0}${shared ? 1 : 0}`)
    return this.buildVertex(node)
  }

  /** The vertex feature of a node, if it has one */
  buildVertex(node: OsmNode): Feature | undefined {
    const state = this.vertexState.get(node.id)
    if (!state) return undefined
    const coordinates = coordinateOf(node)
    if (!coordinates) return undefined
    const props: VertexProps = {
      id: node.id,
      t: state[0] === '1' ? 1 : 0,
      s: state[1] === '1' ? 1 : 0,
    }
    markEdit(props, this.editOf(node.id))
    markReadOnly(props, this.isLocked(node.id))
    markLevels(props, this.floorsOfVertex(node))
    if (hasDirectionTags(node.tags)) addViewfields(props, node, this.data.history.staging.graph)
    const icon = props.t
      ? this.presets?.match(node.tags, 'vertex', [coordinates[0]!, coordinates[1]!]).icon
      : undefined
    if (icon) props.icon = icon
    return {
      type: 'Feature',
      id: props.id,
      properties: props,
      geometry: { type: 'Point', coordinates },
    }
  }

  /** The incomplete multipolygon that draws an untagged member's outline: the first of its relations that waits */
  private waitingOwner(wayId: string) {
    for (const relationId of this.data.wayMultipolygons.get(wayId) ?? []) {
      if (this.pendingRelations.has(relationId)) return relationId
    }
    return undefined
  }

  /** The outline of an untagged member of an incomplete multipolygon, styled by that multipolygon (partialFeature) */
  private partialOutline(id: string, coords: Position[], relationId: string) {
    const relation = this.data.relation(relationId)
    if (!relation) return undefined
    const tags = outlineTags(this.data, relation)
    // the member follows the multipolygon's filter, as its area would
    if (this.isFiltered(id, tags, 'area', false)) return undefined
    const lens = this.lensOf(tags, 'area')
    if (lens?.hidden) {
      this.states.set(id, 'hidden')
      return undefined
    }
    const feature = partialFeature(id, coords, tags)
    markReadOnly(feature, this.isLocked(id))
    return { source: 'lines' as const, feature: lockLine(restyleLine(feature, lens)) }
  }

  /** Builds a way into the batch, once per build (`seen`): its outline, or its own feature */
  private outline(way: OsmWay, out: FeatureBatch, seen: Set<string>) {
    if (seen.has(way.id)) return
    seen.add(way.id)
    const drawn = this.buildWay(way)
    if (drawn) out[drawn.source].push(drawn.feature)
  }

  /**
   * Draws the loaded untagged members of an incomplete multipolygon as its outline. `fresh`: the relation
   * itself came or changed, so every member is drawn again; else only the members that came with this merge.
   */
  private outlineMembers(
    relation: OsmRelation,
    fresh: boolean,
    out: FeatureBatch,
    seen: Set<string>,
  ) {
    for (const m of relation.members) {
      if (m.type !== 'way') continue
      const way = this.data.way(m.id)
      if (!way || hasInterestingTags(way.tags)) continue
      if (!fresh && this.built.has(m.id)) continue
      if (this.waitingOwner(m.id) !== relation.id) continue
      this.outline(way, out, seen)
    }
  }

  /**
   * A multipolygon that is complete now draws its members as its area. Their outlines leave the map, unless
   * another incomplete multipolygon of the member is waiting for it: then the member takes that one's style.
   */
  private releaseMembers(relation: OsmRelation, out: FeatureBatch, seen: Set<string>) {
    for (const m of relation.members) {
      if (m.type !== 'way') continue
      const way = this.data.way(m.id)
      if (!way || hasInterestingTags(way.tags)) continue
      if (this.waitingOwner(m.id) !== undefined) this.outline(way, out, seen)
      else if (this.built.has(m.id)) this.leaving.push(['lines', m.id])
    }
  }

  /**
   * The incomplete multipolygons this merge touches, as `fresh` flags: a relation that came with it (true),
   * or one with a member that came with it (false; true when that member is tagged and gives an old-style
   * multipolygon its outline). Undefined while no multipolygon waits, so a complete map pays nothing here.
   */
  private touchedPending(added: MergeResult) {
    if (this.pendingRelations.size === 0) return undefined
    const touched = new Map<string, boolean>()
    for (const relation of added.relations) {
      if (this.pendingRelations.has(relation.id)) touched.set(relation.id, true)
    }
    for (const way of added.ways) {
      const relationIds = this.data.wayMultipolygons.get(way.id)
      if (!relationIds) continue
      const tagged = hasInterestingTags(way.tags)
      for (const id of relationIds) {
        if (!this.pendingRelations.has(id)) continue
        const oldStyle = Object.keys(this.data.relation(id)?.tags ?? {}).every((k) => k === 'type')
        const fresh = touched.get(id) ?? false
        touched.set(id, fresh || (tagged && oldStyle))
      }
    }
    return touched
  }

  /** Features for everything a merge added. Call once per merge, in order. */
  build(added: MergeResult) {
    const { data } = this
    const out: FeatureBatch = { areas: [], lines: [], points: [], vertices: [] }
    // the ways drawn as outlines of a multipolygon in this build, each once
    const seen = new Set<string>()

    for (const relation of added.relations) {
      if (relation.tags.type === 'multipolygon') this.pendingRelations.add(relation.id)
    }
    const waiting = this.touchedPending(added)
    for (const id of this.pendingRelations) {
      const relation = data.relation(id)
      if (!relation) continue
      const polygons = multipolygon(data, relation)
      if (!polygons) {
        const fresh = waiting?.get(id)
        if (fresh !== undefined) this.outlineMembers(relation, fresh, out, seen)
        continue
      }
      this.pendingRelations.delete(id)
      this.releaseMembers(relation, out, seen)
      // old-style multipolygons carry their tags on the outer way
      let tags = relation.tags
      if (Object.keys(tags).every((k) => k === 'type')) {
        const outer = relation.members.find((m) => m.type === 'way' && m.role !== 'inner')
        const outerWay = outer && data.way(outer.id)
        tags = { ...outerWay?.tags }
      }
      const first = !this.built.has(id)
      this.built.add(id)
      if (this.isFiltered(id, tags, 'area', first)) continue
      const lens = this.lensOf(tags, 'area')
      if (lens?.hidden) {
        this.states.set(id, 'hidden')
        continue
      }
      const feature = areaFeature(id, polygons, tags, tagClasses(tags))
      markEdit(feature, this.editOf(id))
      markReadOnly(feature, this.isLocked(id))
      out.areas.push(lockArea(restyleArea(feature, lens)))
    }

    for (const way of added.ways) {
      if (this.built.has(way.id)) continue
      const built = this.buildWay(way)
      if (built) out[built.source].push(built.feature)
    }

    // Vertices and points. A node's role can change when a later tile brings another way.
    const touched = new Set<OsmNode>(added.nodes)
    for (const way of added.ways) {
      for (const nodeId of way.nodes) {
        const node = data.node(nodeId)
        if (node) touched.add(node)
      }
    }
    for (const node of touched) {
      const uses = data.nodeUses.get(node.id) ?? 0
      const tagged = hasInterestingTags(node.tags)
      const id = node.id
      if (uses === 0) {
        if (!tagged || this.built.has(id)) continue
        const point = this.buildPoint(node)
        if (point) out.points.push(point)
        continue
      }
      // iD only draws vertices that matter while nothing is selected: tagged, junctions, way ends
      const shared = isJunction(data, node.id)
      if (!tagged && !shared && !data.endpoints.has(node.id)) continue
      if (this.isVertexFiltered(id)) continue
      const state = `${tagged ? 1 : 0}${shared ? 1 : 0}`
      if (this.vertexState.get(node.id) === state) continue
      const coordinates = coordinateOf(node)
      if (!coordinates) continue
      this.vertexState.set(node.id, state)
      const props: VertexProps = { id, t: tagged ? 1 : 0, s: shared ? 1 : 0 }
      markLevels(props, this.floorsOfVertex(node))
      if (hasDirectionTags(node.tags)) addViewfields(props, node, this.data.history.staging.graph)
      const icon = tagged
        ? this.presets?.match(node.tags, 'vertex', [coordinates[0]!, coordinates[1]!]).icon
        : undefined
      if (icon) props.icon = icon
      out.vertices.push({
        type: 'Feature',
        id,
        properties: props,
        geometry: { type: 'Point', coordinates },
      })
    }
    return out
  }
}

/**
 * iD's `isConnected` (osmNode): a node is a junction when one of its ways is a line with tags, or when its one
 * way passes it twice. Two buildings that share a wall do not make one, so their corners are not drawn.
 */
function isJunction(data: OsmData, nodeId: string) {
  // nodeWays lists a way once for each time it passes the node
  const ways = data.nodeWays.get(nodeId) ?? []
  const first = ways[0]
  if (ways.every((wayId) => wayId === first)) return ways.length > 1
  for (const wayId of ways) {
    const way = data.way(wayId)
    if (!way || !hasInterestingTags(way.tags)) continue
    const { nodes } = way
    const closed = nodes.length > 1 && nodes[0] === nodes[nodes.length - 1]
    if (!isArea(way.tags, closed)) return true
  }
  return false
}

/** Properties of a selected line's outline in the highlight source (layers.ts selectionOutlineLayers) */
export type OutlineProps = { state: 'outline'; cw: number }

/**
 * The outline of a selected way that is drawn as a line: its geometry, with the width of its casing, so the outline
 * runs around the road as the editor draws it. Undefined for an area and a way that is not loaded.
 */
export function wayOutline(
  data: OsmData,
  wayId: string,
): Feature<LineString, OutlineProps> | undefined {
  const way = data.way(wayId)
  if (!way) return undefined
  const { nodes } = way
  const closed = nodes.length > 1 && nodes[0] === nodes[nodes.length - 1]
  if (isArea(way.tags, closed)) return undefined
  const coordinates: Position[] = []
  for (const nodeId of nodes) {
    const at = coordinateOf(data.node(nodeId))
    if (at) coordinates.push(at)
  }
  if (coordinates.length < 2) return undefined
  const style = resolveWayStyle(tagClasses(way.tags), 'line')
  return {
    type: 'Feature',
    properties: { state: 'outline', cw: style.casing.width },
    geometry: { type: 'LineString', coordinates },
  }
}

/** Properties of a selected area's band in the highlight source (layers.ts selectionOutlineLayers) */
export type AreaOutlineProps = { state: 'outline-area' }

/**
 * The rings of a selected area (a closed way drawn as an area, or a multipolygon) as lines for the band around it. Each
 * ring runs as the area's own rings do (orient: outer rings counter-clockwise, inner ones clockwise), so a positive
 * `line-offset` puts the band outside the area, and inside a hole (measured in the browser: as a line, unlike the
 * area's polygon, the ring is not rewound by MapLibre). Empty for a line, and for a multipolygon whose rings
 * do not close.
 */
export function areaOutline(data: OsmData, id: string): Feature<LineString, AreaOutlineProps>[] {
  let polygons: Position[][][] | undefined
  if (id.charAt(0) === 'w') {
    const way = data.way(id)
    if (!way) return []
    const coords = wayCoords(data, way)
    const closed = way.nodes.length > 1 && way.nodes[0] === way.nodes[way.nodes.length - 1]
    if (!isArea(way.tags, closed) || coords.length < 4) return []
    polygons = [[coords]]
  } else if (id.charAt(0) === 'r') {
    const relation = data.relation(id)
    if (!relation || relation.tags.type !== 'multipolygon') return []
    polygons = multipolygon(data, relation)
  }
  return (polygons ?? []).flatMap((rings) =>
    rings.map((ring, i) => ({
      type: 'Feature' as const,
      properties: { state: 'outline-area' as const },
      geometry: { type: 'LineString' as const, coordinates: fromMidEdge(orient(ring, i === 0)) },
    })),
  )
}

/**
 * A closed ring that starts and ends in the middle of its first edge. A line's ends are not joined: had it started at a
 * corner, the band's mitred corner would have a notch there. In the middle of an edge the two flat ends meet straight.
 */
function fromMidEdge(ring: Position[]): Position[] {
  const [a, b] = [ring[0]!, ring[1]!]
  const mid: Position = [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2]
  return [mid, ...ring.slice(1), mid]
}

/** Properties of a selected node's ring in the highlight source */
export type NodeOutlineProps = { state: 'outline-node'; kind: 'vertex' | 'point' }

/**
 * The ring of a selected node: a vertex (a node of a way) or a point. None for an address, which has its plaque's
 * shadow, and for a node that is not loaded.
 */
export function nodeOutline(
  data: OsmData,
  id: string,
): Feature<Point, NodeOutlineProps> | undefined {
  const node = data.node(id)
  const at = coordinateOf(node)
  if (!node || !at) return undefined
  const vertex = (data.nodeWays.get(id)?.length ?? 0) > 0
  if (!vertex && isAddressTags(node.tags)) return undefined
  return {
    type: 'Feature',
    properties: { state: 'outline-node', kind: vertex ? 'vertex' : 'point' },
    geometry: { type: 'Point', coordinates: at },
  }
}

/** All nodes of a way as vertex features, for showing a selected way's shape points */
export function wayVertices(data: OsmData, wayId: string) {
  const way = data.way(wayId)
  if (!way) return []
  const out: Feature<Point>[] = []
  for (const nodeId of new Set(way.nodes)) {
    const coordinates = coordinateOf(data.node(nodeId))
    if (coordinates)
      out.push({
        type: 'Feature',
        properties: { id: nodeId },
        geometry: { type: 'Point', coordinates },
      })
  }
  return out
}
