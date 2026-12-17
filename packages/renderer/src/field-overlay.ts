/**
 * The map's picture of the field that has the focus or the pointer on it, drawn on the selected way:
 *
 * - `side`: a dashed helper line with arrows beside the way on one side (or both), however the way bends.
 * - `width`: the width as a translucent band on the ground, beside the way (on a side) or around
 *   it, with its value as a label. The band is a polygon built in metres, not a line of pixels, so
 *   it keeps its real width at every zoom and latitude: MapLibre's line-width is in pixels, and a
 *   pixel expression would need the zoom inside a data-driven expression.
 * - `cones`: the viewfield cones a selected node would have with a direction value, while a button of that value is
 *   hovered or focused (a sign's "Forward" / "Backward" / "Both"), drawn as a preview (viewfield.ts).
 *
 * Pure: no MapLibre here. The engine (engine.ts setFieldOverlay) puts the features into the highlight source.
 */
import type { Feature, LineString, Point, Polygon } from 'geojson'
import { fieldSideOffset } from './field-side'

export type Side = 'left' | 'right'
/** Which side of the way a feature is about: left or right of its direction, or both */
export type SideChoice = Side | 'both'

export type FieldOverlay =
  | { kind: 'side'; side: SideChoice }
  | {
      kind: 'cones'
      /** A direction key of the selected node: `direction`, `traffic_sign:direction`, `camera:direction`, ... */
      key: string
      /** The value the node would have: a bearing, a cardinal, `forward`, `backward` or `both` */
      value: string
    }
  | {
      kind: 'width'
      /** The width on the ground, in metres */
      metres: number
      /** Absent: a band centred on the way. Else the band lies beside it, on that side or on both. */
      side?: SideChoice
      /** For a side band: metres from the way's centre line to the band's inner edge (half the road width) */
      offsetMetres?: number
      /** The text on the band. Default: the width, e.g. "3.5 m" */
      label?: string
    }

/** A position in lon/lat (degrees) */
export type LonLat = [number, number]
/** A position on screen, in CSS pixels */
export type Point2 = [number, number]

/** A miter at a corner of an offset band is cut when it would be longer than this many offsets */
const MITER_LIMIT = 3
const EARTH_RADIUS = 6378137

/** A flat frame in metres around `origin`: x east, y north. Good for a band a few tens of metres wide. */
function frame(origin: LonLat) {
  const [lon0, lat0] = origin
  const degree = (Math.PI / 180) * EARTH_RADIUS
  const cos = Math.cos((lat0 * Math.PI) / 180)
  return {
    to: ([lon, lat]: LonLat): Point2 => [(lon - lon0) * degree * cos, (lat - lat0) * degree],
    from: ([x, y]: Point2) => [lon0 + x / (degree * cos), lat0 + y / degree],
  }
}

/**
 * A polyline moved sideways by `distance` metres: positive is left of its direction (north up,
 * so left is the anticlockwise normal). A corner is extended as a miter, up to MITER_LIMIT.
 */
export function offsetLine(points: Point2[], distance: number) {
  const normals: Point2[] = points.slice(1).map((p, i) => {
    const a = points[i]!
    const dx = p[0] - a[0]
    const dy = p[1] - a[1]
    const length = Math.hypot(dx, dy) || 1
    return [-dy / length, dx / length]
  })
  const moved: Point2[] = points.map((p, i) => {
    const before = normals[i - 1] ?? normals[i]!
    const after = normals[i] ?? normals[i - 1]!
    let nx = before[0] + after[0]
    let ny = before[1] + after[1]
    const length = Math.hypot(nx, ny)
    if (length < 1e-6) {
      nx = after[0]
      ny = after[1]
    } else {
      nx /= length
      ny /= length
    }
    const cos = nx * after[0] + ny * after[1]
    const scale = Math.min(1 / Math.max(cos, 1e-6), MITER_LIMIT)
    return [p[0] + nx * distance * scale, p[1] + ny * distance * scale]
  })
  return moved
}

/** The point a label sits on: the middle of a polyline (the middle vertex, or between the two middle ones) */
function middleOf(points: Point2[]): Point2 {
  const n = points.length
  if (n % 2 === 1) return points[(n - 1) / 2]!
  const a = points[n / 2 - 1]!
  const b = points[n / 2]!
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

/** A width as the text on its band: "3.5 m" */
export function formatMetres(metres: number) {
  return `${Number(metres.toFixed(2))} m`
}

/**
 * The features that draw `overlay` on the way `line` (lon/lat, at least two points). `casing` is the width of the way's
 * casing in px, which a side line keeps clear of (field-side.ts).
 */
export function fieldOverlayFeatures(overlay: FieldOverlay, line: LonLat[], casing = 0): Feature[] {
  if (overlay.kind === 'cones') return []
  if (line.length < 2) return []
  if (overlay.kind === 'side') {
    return sidesOf(overlay.side).map((side) => ({
      type: 'Feature',
      properties: {
        id: `field-side-${side}`,
        state: 'field-side',
        side,
        off: fieldSideOffset(casing),
      },
      geometry: { type: 'LineString', coordinates: line } satisfies LineString,
    }))
  }

  const metres = overlay.metres
  if (!(metres > 0)) return []
  const to = frame(line[0]!)
  const centre = line.map(to.to)
  // a centred band runs from +half to -half; a side band from the road's edge out by the width
  const bands: { id: string; from: number; to: number }[] = []
  if (overlay.side === undefined) {
    bands.push({ id: 'field-band-way', from: metres / 2, to: -metres / 2 })
  } else {
    const edge = overlay.offsetMetres ?? 0
    for (const side of sidesOf(overlay.side)) {
      const sign = side === 'left' ? 1 : -1
      bands.push({
        id: `field-band-${side}`,
        from: sign * edge,
        to: sign * (edge + metres),
      })
    }
  }

  const features: Feature[] = []
  for (const band of bands) {
    const inner = offsetLine(centre, band.from)
    const outer = offsetLine(centre, band.to).reverse()
    const ring = [...inner, ...outer].map(to.from)
    ring.push(ring[0]!)
    features.push({
      type: 'Feature',
      properties: { id: band.id, state: 'field-band' },
      geometry: { type: 'Polygon', coordinates: [ring] } satisfies Polygon,
    })
    const at = to.from(middleOf(offsetLine(centre, (band.from + band.to) / 2)))
    features.push({
      type: 'Feature',
      properties: {
        id: `${band.id}-label`,
        state: 'field-label',
        label: overlay.label ?? formatMetres(metres),
      },
      geometry: { type: 'Point', coordinates: at } satisfies Point,
    })
  }
  return features
}

function sidesOf(choice: SideChoice) {
  return choice === 'both' ? ['left', 'right'] : [choice]
}

/**
 * Who asks for an overlay: the inspector's field list (`fields`), which keeps its own while a control has the focus, or
 * the rest of the sidebar (`other`: the modules' sections and the tags sheet share one), while the pointer is on it.
 */
export type OverlaySource = 'fields' | 'other'
export type OverlayRequests = Partial<Record<OverlaySource, FieldOverlay>> & {
  /** Who asked last: its overlay is shown over the other one */
  latest?: OverlaySource
}

/**
 * The requests after `source` asks for `overlay` (null: for none). A null takes away only the source's own, so a pointer
 * that leaves a module's section does not clear the overlay of the field with the focus, and a pointer that crosses the
 * field list does not clear that of the tags sheet's focused cell. A module's section takes its own away when it goes.
 */
export function withOverlayRequest(
  requests: OverlayRequests,
  source: OverlaySource,
  overlay: FieldOverlay | null,
): OverlayRequests {
  return { ...requests, [source]: overlay ?? undefined, ...(overlay ? { latest: source } : {}) }
}

/** The overlay to show of the requests: the newer one, else the one that is left */
export function requestedOverlay(requests: OverlayRequests): FieldOverlay | null {
  const newer = requests.latest === 'fields' ? requests.fields : requests.other
  return newer ?? requests.fields ?? requests.other ?? null
}

/**
 * The overlay the map draws now. While a measure is under way the map shows the measure's magnifier
 * and tape, and nothing of a field: a width band would be in the way of the points that are clicked.
 * The overlay the field asked for is kept by the engine and drawn again when the measure ends.
 */
export function drawnFieldOverlay(
  overlay: FieldOverlay | null,
  measuring: boolean,
): FieldOverlay | null {
  return measuring ? null : overlay
}
