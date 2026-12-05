/**
 * The blocks of the road network and the distances between roads, for the rules of the assumed zones (TILDA's
 * `trafficSignZones.sql`, steps 1 to 3): an assumed zone needs a whole block, a part without one near a zone of the
 * same speed is a candidate. Pure: plain coordinates in, numbers out.
 *
 * - Blocks: the faces of the network of road edges (two neighbouring nodes of a road way), as `ST_Polygonize` makes
 *   them: dead ends are dropped first, faces of 250,000 m² or more are none. Coordinates are projected to metres
 *   around the first node, which is exact enough for the loaded area of an editor.
 * - The share of a zone on a block: the length of its border edges with the zone key over its perimeter.
 */

export type Point = readonly [number, number]

/** An edge between two neighbouring nodes of road ways, with the ways that use it */
export type Edge = { a: string; b: string; ways: string[] }

/** A face of the network: its edges and size, in metres */
export type Block = { edges: Edge[]; perimeter: number; area: number }

/** As TILDA: a larger face is no block (a field, a park ringed by main roads) */
const MAX_BLOCK_AREA = 250_000

/** Projects lon/lat to metres around a centre: good for distances of a few kilometres */
export function projector(centre: Point) {
  const kx = 111_320 * Math.cos((centre[1] * Math.PI) / 180)
  const ky = 110_540
  return (point: Point): Point => [(point[0] - centre[0]) * kx, (point[1] - centre[1]) * ky]
}

function length(p: Point, q: Point) {
  return Math.hypot(q[0] - p[0], q[1] - p[1])
}

/** The edges of the ways, once per pair of nodes */
export function edgesOf(ways: Iterable<{ id: string; nodes: readonly string[] }>): Edge[] {
  const byKey = new Map<string, Edge>()
  for (const way of ways)
    for (let i = 1; i < way.nodes.length; i++) {
      const a = way.nodes[i - 1]!
      const b = way.nodes[i]!
      if (a === b) continue
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      const edge = byKey.get(key)
      if (edge === undefined) byKey.set(key, { a, b, ways: [way.id] })
      else if (!edge.ways.includes(way.id)) edge.ways.push(way.id)
    }
  return [...byKey.values()]
}

/** The blocks of a network: its faces without the outer one, after the dead ends are dropped */
export function blocksOf(edges: readonly Edge[], at: (node: string) => Point | undefined): Block[] {
  // neighbours per node, without the edges of nodes that have no position
  const around = new Map<string, Map<string, Edge>>()
  const link = (from: string, to: string, edge: Edge) => {
    let map = around.get(from)
    if (!map) around.set(from, (map = new Map()))
    map.set(to, edge)
  }
  for (const edge of edges) {
    if (at(edge.a) === undefined || at(edge.b) === undefined) continue
    link(edge.a, edge.b, edge)
    link(edge.b, edge.a, edge)
  }
  // drop dead ends until none is left: they bound no face
  const stack = [...around.keys()].filter((node) => around.get(node)!.size < 2)
  while (stack.length > 0) {
    const node = stack.pop()!
    const map = around.get(node)
    if (!map) continue
    around.delete(node)
    for (const other of map.keys()) {
      const rest = around.get(other)
      if (!rest) continue
      rest.delete(node)
      if (rest.size < 2) stack.push(other)
    }
  }
  // neighbours in counter-clockwise order
  const order = new Map<string, string[]>()
  for (const [node, map] of around) {
    const p = at(node)!
    const angle = (other: string) => {
      const q = at(other)!
      return Math.atan2(q[1] - p[1], q[0] - p[0])
    }
    order.set(
      node,
      [...map.keys()].sort((x, y) => angle(x) - angle(y)),
    )
  }
  // walk every directed edge once: at each node turn to the next neighbour clockwise from where it came, which
  // keeps the face on the left; the faces with a positive area are the blocks, the outer face of each part is negative
  const seen = new Set<string>()
  const blocks: Block[] = []
  for (const [start, neighbours] of order)
    for (const first of neighbours) {
      if (seen.has(`${start}>${first}`)) continue
      const faceEdges: Edge[] = []
      let perimeter = 0
      let twiceArea = 0
      let from = start
      let to = first
      for (let guard = 0; guard < 100_000 && !seen.has(`${from}>${to}`); guard++) {
        seen.add(`${from}>${to}`)
        const p = at(from)!
        const q = at(to)!
        faceEdges.push(around.get(from)!.get(to)!)
        perimeter += length(p, q)
        twiceArea += p[0] * q[1] - q[0] * p[1]
        const list = order.get(to)!
        const back = list.indexOf(from)
        const next = list[(back - 1 + list.length) % list.length]!
        from = to
        to = next
      }
      const area = twiceArea / 2
      if (area > 0 && area < MAX_BLOCK_AREA) blocks.push({ edges: faceEdges, perimeter, area })
    }
  return blocks
}

/** The share of a block's border that ways with the key make up (`wayHas`: whether a way has the key) */
export function shareOf(
  block: Block,
  wayHas: (wayId: string) => boolean,
  at: (node: string) => Point,
) {
  let length_ = 0
  for (const edge of block.edges)
    if (edge.ways.some(wayHas)) length_ += length(at(edge.a), at(edge.b))
  return block.perimeter === 0 ? 0 : length_ / block.perimeter
}

/** The distance from a point to a line segment, in metres */
function pointToSegment(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

function cross(o: Point, a: Point, b: Point) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
}

/** The distance between two line segments, 0 where they cross */
export function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
  const d1 = cross(c, d, a)
  const d2 = cross(c, d, b)
  const d3 = cross(a, b, c)
  const d4 = cross(a, b, d)
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0
  return Math.min(
    pointToSegment(a, c, d),
    pointToSegment(b, c, d),
    pointToSegment(c, a, b),
    pointToSegment(d, a, b),
  )
}

/** Line segments in a grid, to find the ones near a segment without comparing all of them */
export class SegmentGrid {
  private readonly cells = new Map<string, [Point, Point][]>()
  private readonly size: number

  constructor(size: number) {
    this.size = size
  }

  private keys(a: Point, b: Point, pad: number) {
    const s = this.size
    const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / s)
    const x1 = Math.floor((Math.max(a[0], b[0]) + pad) / s)
    const y0 = Math.floor((Math.min(a[1], b[1]) - pad) / s)
    const y1 = Math.floor((Math.max(a[1], b[1]) + pad) / s)
    const keys: string[] = []
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${x},${y}`)
    return keys
  }

  add(a: Point, b: Point) {
    for (const key of this.keys(a, b, 0)) {
      let list = this.cells.get(key)
      if (!list) this.cells.set(key, (list = []))
      list.push([a, b])
    }
  }

  /** Whether a segment of the grid lies within `distance` of the segment a–b */
  near(a: Point, b: Point, distance: number) {
    for (const key of this.keys(a, b, distance))
      for (const [c, d] of this.cells.get(key) ?? [])
        if (segmentDistance(a, b, c, d) <= distance) return true
    return false
  }
}
