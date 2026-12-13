/**
 * One hull around one way for the selection's outline (layers.ts selectionOutlineLayers).
 *
 * The outline is a ring drawn with `line-gap-width`: MapLibre strokes the line twice, at the gap's distance on either
 * side. Where a way turns sharply, or turns on a short piece, the inner stroke of one leg runs on across the other leg,
 * and one way looks like two crossed rings (Tobias, 2026-12-12). Two ways that meet at a node may cross like that, one
 * way may not. For such a way the outline is its hull instead: the edge of everything within the ring's distance of
 * the way, as lines (the parts of the offset lines and of the circles round the nodes that no other part of the way
 * comes closer to). Pure: positions in, positions out.
 *
 * Distances are in screen pixels, so the hull is made for one zoom; the engine makes it again when the zoom changes
 * (engine.ts refreshForView). Only ways that need it get one: a straight or gently bent way keeps the cheap gap ring.
 */
import type { Feature, LineString, MultiLineString, Position } from 'geojson'

type Point = [number, number]

/** The selection ring's edge and hue widths in px; layers.ts draws the ring with them */
export const RING_EDGE_WIDTH = 5
export const RING_HUE_WIDTH = 2.5

/** The gap of a line's outline in px, from its casing width: the road's casing and 8 px on each side (layers.ts) */
export function outlineGap(casingWidth: number): number {
  return Math.max(casingWidth + 16, 20)
}

/** From the way's middle to the middle of the ring's edge stroke and of its hue stroke, as `line-gap-width` puts them */
export function ringRadii(casingWidth: number): { edge: number; hue: number } {
  const gap = outlineGap(casingWidth)
  return { edge: gap / 2 + RING_EDGE_WIDTH / 2, hue: (gap + 1) / 2 + RING_HUE_WIDTH / 2 }
}

const TILE_SIZE = 512

/** A position in Mercator pixels at this zoom (MapLibre's 512 px tiles) */
export function toPixels([lon, lat]: Position, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom
  const sin = Math.sin(((lat ?? 0) * Math.PI) / 180)
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)
  return [(((lon ?? 0) + 180) / 360) * scale, y * scale]
}

export function fromPixels([x, y]: Point, zoom: number): Position {
  const scale = TILE_SIZE * 2 ** zoom
  const lon = (x / scale) * 360 - 180
  const n = Math.PI - (2 * Math.PI * y) / scale
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n))
  return [lon, lat]
}

/** The angle between two legs below which a bend always gets a hull */
const SHARP_ANGLE = Math.PI / 2

/**
 * Whether the gap ring of these points (pixels) would cross the way: at a bend, the inner strokes of the two legs meet
 * `radius / tan(angle / 2)` from the node, and when that is further than one leg is long, they run on across it. And
 * where two parts of the way that do not meet at a node come closer than the ring (a hairpin's legs, a way that runs
 * back beside itself), each part's ring runs through the other's.
 */
export function needsHull(points: readonly Point[], radius: number): boolean {
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, ay] = points[i - 1]!
    const [bx, by] = points[i]!
    const [cx, cy] = points[i + 1]!
    const inX = ax - bx
    const inY = ay - by
    const outX = cx - bx
    const outY = cy - by
    const inLength = Math.hypot(inX, inY)
    const outLength = Math.hypot(outX, outY)
    if (inLength === 0 || outLength === 0) continue
    // the angle between the two legs: 0 is a hairpin, π a straight line
    const cos = Math.max(-1, Math.min(1, (inX * outX + inY * outY) / (inLength * outLength)))
    const angle = Math.acos(cos)
    // sharper than a right angle: MapLibre does not cut the inner strokes at their meeting point there, they run on
    // into the other leg (seen in the browser, 2026-12-12)
    if (angle < SHARP_ANGLE) return true
    const reach = radius / Math.tan(angle / 2)
    if (reach > Math.min(inLength, outLength)) return true
  }
  return comesClose(points, radius)
}

/** The steps the offset lines are tested in by `comesClose`, in px */
const CLOSE_STEP = 8

/** Whether the offset line of a segment comes closer than `radius` to a segment that is not its neighbour */
function comesClose(points: readonly Point[], radius: number): boolean {
  const segments = segmentsOf(points)
  if (segments.length < 3) return false
  // a closed way: its first and last segments meet at the first node, they are neighbours too
  const closed = samePoint(points[0]!, points[points.length - 1]!)
  const last = segments.length - 1
  const grid = new SegmentGrid(segments, radius)
  const limit = radius * (1 - 1e-3)
  for (let i = 0; i < segments.length; i++) {
    const near = (j: number) =>
      Math.abs(i - j) < 2 || (closed && ((i === 0 && j === last) || (i === last && j === 0)))
    const [a, b] = segments[i]!
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length === 0) continue
    const nx = (-(b[1] - a[1]) / length) * radius
    const ny = ((b[0] - a[0]) / length) * radius
    const pieces = Math.max(1, Math.ceil(length / CLOSE_STEP))
    for (let k = 0; k <= pieces; k++) {
      const at = lerp(a, b, k / pieces)
      for (const q of [[at[0] + nx, at[1] + ny] as Point, [at[0] - nx, at[1] - ny] as Point]) {
        if (grid.distance(q, limit, near) < limit) return true
      }
    }
  }
  return false
}

/** The steps a piece of the hull is cut into to test it, in px */
const STEP = 2
/** Sides of the circle round a node */
const CIRCLE_SIDES = 48

/**
 * The hull's edge at `radius` from the points (pixels), as lines: the parts of the offset lines of each segment and of
 * the circle round each node that no part of the way comes closer to than `radius`.
 */
export function hullLines(points: readonly Point[], radius: number): Point[][] {
  const segments = segmentsOf(points)
  if (segments.length === 0) return []
  const candidates: Point[][] = []
  for (const [a, b] of segments) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length === 0) continue
    const nx = (-(b[1] - a[1]) / length) * radius
    const ny = ((b[0] - a[0]) / length) * radius
    candidates.push([
      [a[0] + nx, a[1] + ny],
      [b[0] + nx, b[1] + ny],
    ])
    candidates.push([
      [a[0] - nx, a[1] - ny],
      [b[0] - nx, b[1] - ny],
    ])
  }
  // the polygon round the circle, not in it: the middle of each side is then at the radius and passes the test below
  const outer = radius / Math.cos(Math.PI / CIRCLE_SIDES)
  for (const [x, y] of points) {
    const circle: Point[] = []
    for (let k = 0; k <= CIRCLE_SIDES; k++) {
      const turn = (2 * Math.PI * k) / CIRCLE_SIDES
      circle.push([x + outer * Math.cos(turn), y + outer * Math.sin(turn)])
    }
    candidates.push(circle)
  }
  const grid = new SegmentGrid(segments, radius)
  const limit = radius * (1 - 1e-6)
  const outside = (q: Point) => grid.distance(q, limit) >= limit
  const lines: Point[][] = []
  for (const candidate of candidates) {
    let run: Point[] = []
    // the side of the candidate the run's last point is on: points on one side are in a straight line, so a run keeps
    // only where it starts and ends on a side, not a point every STEP
    let side = -1
    const close = () => {
      if (run.length > 1) lines.push(run)
      run = []
      side = -1
    }
    for (let i = 1; i < candidate.length; i++) {
      const a = candidate[i - 1]!
      const b = candidate[i]!
      const pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
      for (let k = 0; k < pieces; k++) {
        const from = lerp(a, b, k / pieces)
        const to = lerp(a, b, (k + 1) / pieces)
        if (outside(lerp(from, to, 0.5))) {
          if (run.length === 0) run.push(from)
          if (side === i && run.length > 1) run[run.length - 1] = to
          else run.push(to)
          side = i
        } else close()
      }
    }
    close()
  }
  return joinRuns(lines)
}

/**
 * Within this many px two ends of runs are one point: a run is cut where a test piece of STEP px fails, so two runs that
 * meet where two offset lines cross end up to a STEP apart
 */
const JOIN = STEP * 1.5

/**
 * The runs joined where one ends where another starts or ends: one line for each closed part of the hull, so that the
 * round caps of the pieces do not lie over each other (a lighter ring, hovered, shows them darker there).
 */
function joinRuns(runs: Point[][]): Point[][] {
  const cellOf = ([x, y]: Point) => [Math.floor(x / JOIN), Math.floor(y / JOIN)] as const
  const byEnd = new Map<string, number[]>()
  const add = (at: Point, index: number) => {
    const [x, y] = cellOf(at)
    const list = byEnd.get(`${x},${y}`) ?? []
    list.push(index)
    byEnd.set(`${x},${y}`, list)
  }
  runs.forEach((run, index) => {
    add(run[0]!, index)
    add(run[run.length - 1]!, index)
  })
  const used = new Set<number>()
  // a run that starts or ends within JOIN of the point: in its cell or one of the cells around it
  const next = (at: Point) => {
    const [cx, cy] = cellOf(at)
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        const found = (byEnd.get(`${x},${y}`) ?? []).find(
          (index) =>
            !used.has(index) &&
            (samePoint(runs[index]![0]!, at, JOIN) ||
              samePoint(runs[index]![runs[index]!.length - 1]!, at, JOIN)),
        )
        if (found !== undefined) return found
      }
    }
    return undefined
  }
  const lines: Point[][] = []
  for (let start = 0; start < runs.length; start++) {
    if (used.has(start)) continue
    used.add(start)
    const line = [...runs[start]!]
    // on from the end, then back from the start
    for (const grow of ['end', 'start'] as const) {
      for (;;) {
        const tip = grow === 'end' ? line[line.length - 1]! : line[0]!
        const index = next(tip)
        if (index === undefined) break
        used.add(index)
        const run = runs[index]!
        const forward = samePoint(run[0]!, tip, JOIN) ? run : [...run].reverse()
        if (grow === 'end') line.push(...forward.slice(1))
        else line.unshift(...forward.reverse().slice(0, -1))
      }
    }
    lines.push(line)
  }
  return lines
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

function segmentsOf(points: readonly Point[]): [Point, Point][] {
  const segments: [Point, Point][] = []
  for (let i = 1; i < points.length; i++) segments.push([points[i - 1]!, points[i]!])
  return segments
}

function samePoint(a: Point, b: Point, within = 1e-9): boolean {
  return Math.abs(a[0] - b[0]) <= within && Math.abs(a[1] - b[1]) <= within
}

/**
 * The segments in square cells of twice the radius, so that the distance from a point is only measured to the segments
 * near it: a long way is not tested against all its segments at every sample. Cells are counted from the first point,
 * which keeps the numbers small at a high zoom.
 */
class SegmentGrid {
  private readonly cells = new Map<string, number[]>()
  private readonly size: number
  private readonly origin: Point

  constructor(
    private readonly segments: readonly [Point, Point][],
    radius: number,
  ) {
    this.size = Math.max(1, radius * 2)
    this.origin = segments[0]?.[0] ?? [0, 0]
    segments.forEach(([a, b], index) => {
      const [x0, y0] = this.cell([Math.min(a[0], b[0]), Math.min(a[1], b[1])])
      const [x1, y1] = this.cell([Math.max(a[0], b[0]), Math.max(a[1], b[1])])
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const list = this.cells.get(`${x},${y}`)
          if (list) list.push(index)
          else this.cells.set(`${x},${y}`, [index])
        }
      }
    })
  }

  private cell([x, y]: Point): [number, number] {
    return [
      Math.floor((x - this.origin[0]) / this.size),
      Math.floor((y - this.origin[1]) / this.size),
    ]
  }

  /**
   * The distance from q to the nearest segment, as far as `below`: a segment further away than that may be missed, and
   * then `below` or more comes back. `skip` leaves segments out by their index.
   */
  distance(q: Point, below: number, skip?: (index: number) => boolean): number {
    const [x0, y0] = this.cell([q[0] - below, q[1] - below])
    const [x1, y1] = this.cell([q[0] + below, q[1] + below])
    let best = Infinity
    const seen = new Set<number>()
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (const index of this.cells.get(`${x},${y}`) ?? []) {
          if (seen.has(index) || skip?.(index)) continue
          seen.add(index)
          const d = distanceToSegment(q, this.segments[index]!)
          if (d < best) best = d
          if (best < below) return best
        }
      }
    }
    return best
  }
}

function distanceToSegment(q: Point, [a, b]: [Point, Point]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length2 = dx * dx + dy * dy
  const t =
    length2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / length2))
  return Math.hypot(q[0] - (a[0] + t * dx), q[1] - (a[1] + t * dy))
}

type Cached = { coordinates: Position[]; casing: number; zoom: number; features: Feature[] }
/**
 * The hulls made last, by the outline's coordinates: the outline is built anew on each hover or refresh, with a new
 * array, so the coordinates are compared by value. A few, as many ways are outlined at once at most.
 */
const cache: Cached[] = []
const CACHE_SIZE = 16
/**
 * The longest way in px that gets a hull; a longer one keeps the gap ring. Above it the hull costs too much while one
 * zooms (each step a few ms per 1000 px); a way that long is mostly outside the screen anyway.
 */
const MAX_HULL_LENGTH = 40_000
/** A hull is made again when the zoom moved by more than this */
const ZOOM_TOLERANCE = 0.05

/**
 * The outlines with each line that needs one replaced by its hull: an `outline-hull-edge` and an `outline-hull`
 * feature (the two strokes of the ring, each at its own distance), with the outline's other properties (`hover`).
 */
export function withHulls(outlines: readonly Feature[], zoom: number): Feature[] {
  const result: Feature[] = []
  for (const feature of outlines) {
    const properties = feature.properties ?? {}
    if (properties.state !== 'outline' || feature.geometry.type !== 'LineString') {
      result.push(feature)
      continue
    }
    const coordinates = (feature.geometry as LineString).coordinates
    const casing = Number(properties.cw ?? 0)
    const known = cache.find(
      (entry) =>
        entry.casing === casing &&
        Math.abs(entry.zoom - zoom) <= ZOOM_TOLERANCE &&
        samePositions(entry.coordinates, coordinates),
    )
    if (known) {
      result.push(
        ...(known.features.length > 0 ? withProps(known.features, properties) : [feature]),
      )
      continue
    }
    const radii = ringRadii(casing)
    // nodes closer together than a pixel add nothing to the hull at this zoom, only cost
    const points = simplify(
      coordinates.map((at) => toPixels(at, zoom)),
      SIMPLIFY,
    )
    const features: Feature[] =
      lengthOf(points) <= MAX_HULL_LENGTH && needsHull(points, radii.edge)
        ? [
            hullFeature(points, radii.edge, zoom, 'outline-hull-edge'),
            hullFeature(points, radii.hue, zoom, 'outline-hull'),
          ]
        : []
    cache.unshift({ coordinates, casing, zoom, features })
    cache.length = Math.min(cache.length, CACHE_SIZE)
    result.push(...(features.length > 0 ? withProps(features, properties) : [feature]))
  }
  return result
}

/** How far in px the simplified way may leave the way's nodes */
const SIMPLIFY = 0.5

/** The points with those left out that lie within `tolerance` of the line kept around them (Douglas–Peucker) */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length < 3) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length > 0) {
    const [first, last] = stack.pop()!
    let furthest = -1
    let distance = tolerance
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i]!, [points[first]!, points[last]!])
      if (d > distance) {
        distance = d
        furthest = i
      }
    }
    if (furthest !== -1) {
      keep[furthest] = 1
      stack.push([first, furthest], [furthest, last])
    }
  }
  return points.filter((_, i) => keep[i] === 1)
}

function lengthOf(points: readonly Point[]): number {
  let length = 0
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1])
  }
  return length
}

function samePositions(a: readonly Position[], b: readonly Position[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  return a.every((at, i) => at[0] === b[i]![0] && at[1] === b[i]![1])
}

function hullFeature(
  points: readonly Point[],
  radius: number,
  zoom: number,
  state: string,
): Feature<MultiLineString> {
  return {
    type: 'Feature',
    properties: { state },
    geometry: {
      type: 'MultiLineString',
      coordinates: hullLines(points, radius).map((line) => line.map((p) => fromPixels(p, zoom))),
    },
  }
}

/** The hull's features with the outline's properties (its `hover`), the hull's own state kept */
function withProps(features: readonly Feature[], properties: Record<string, unknown>): Feature[] {
  return features.map((hull) => ({
    ...hull,
    properties: { ...properties, state: hull.properties?.state },
  }))
}
