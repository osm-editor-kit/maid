/**
 * The order of a task list: one walk through all its tasks, which both the list shows and "Next open task" follows
 * (Tobias, 2026-12-15: after a click in the list, "Next" went to a place the list gave no hint of). From a start point
 * the walk takes the nearest task, and from each task the one whose line starts where this one's line ends (the way
 * that follows in drawing direction, the straightest if there are several), else the nearest task not walked yet.
 *
 * It depends only on the file and the start point, not on statuses, edits or where the map is now, so it stays the
 * same while the person works and after a reload. It is computed when a list opens and on "sort again from here"
 * (open.ts keeps the start point).
 */
import type { Task } from '@osm-editor-kit/maid-tasks'

/** A point as [lon, lat] */
export type Pos = readonly [number, number]

/** The points of a task, and whether they are a line with a direction */
export type TaskShape = { points: readonly Pos[]; line: boolean }

/** A line that starts this close to where the last one ended continues it */
const JOIN_METRES = 1.5
/** Points looked at per task for the distance; longer geometries are thinned, which is close enough for "nearest" */
const MAX_POINTS = 60

/** The shape of a task in the file: a line in its order, the outer ring of an area, a point */
export function taskShape(task: Pick<Task, 'geometry'>): TaskShape {
  const geometry = task.geometry
  switch (geometry.type) {
    case 'Point':
      return { points: [pos(geometry.coordinates)], line: false }
    case 'LineString':
      return { points: geometry.coordinates.map(pos), line: geometry.coordinates.length > 1 }
    case 'MultiLineString':
      return { points: geometry.coordinates.flat().map(pos), line: false }
    case 'Polygon':
      return { points: (geometry.coordinates[0] ?? []).map(pos), line: false }
    case 'MultiPolygon':
      return {
        points: geometry.coordinates.flatMap((rings) => rings[0] ?? []).map(pos),
        line: false,
      }
  }
}

/**
 * The indexes of all tasks in the order of the walk from `start` (the first task of the file without one). Equal
 * distances are settled by the place in the file, so the same input always gives the same order.
 */
export function walkOrder(shapes: readonly TaskShape[], start?: Pos): number[] {
  const flat = project(shapes)
  const left = new PointTree(flat)
  const starts = lineStarts(flat, shapes)
  const order: number[] = []
  const walked = new Uint8Array(shapes.length)
  const take = (index: number) => {
    walked[index] = 1
    left.remove(index)
    order.push(index)
  }

  let at = start ? left.nearest([flat.toFlat(start)]) : shapes.findIndex((s) => s.points.length > 0)
  while (at !== undefined && at >= 0) {
    take(at)
    const here = flat.tasks[at]!
    at =
      (shapes[at]!.line ? following(here, starts, flat, walked) : undefined) ?? left.nearest(here)
  }
  // a task without a point has no place on the walk: it comes last, in file order
  shapes.forEach((_, index) => {
    if (!walked[index]) order.push(index)
  })
  return order
}

/** A point in metres on a flat map of the list */
type Flat = readonly [number, number]

type Projected = { tasks: Flat[][]; toFlat: (point: Pos) => Flat }

/** The thinned points of every task in metres, flat-earth around the middle latitude of the list */
function project(shapes: readonly TaskShape[]): Projected {
  let south = Infinity
  let north = -Infinity
  for (const { points } of shapes) {
    for (const [, lat] of points) {
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
  }
  const middle = south <= north ? (south + north) / 2 : 0
  const perLon = Math.cos((middle * Math.PI) / 180) * 111_320
  const toFlat = (point: Pos): Flat => [point[0] * perLon, point[1] * 111_320]
  return { tasks: shapes.map(({ points }) => thin(points).map(toFlat)), toFlat }
}

const cellOf = (metres: number) => Math.floor(metres / JOIN_METRES)

/** The lines by the cell their first point is in */
function lineStarts(flat: Projected, shapes: readonly TaskShape[]): Map<string, number[]> {
  const cells = new Map<string, number[]>()
  flat.tasks.forEach((points, index) => {
    if (!shapes[index]!.line || points.length < 2) return
    const key = `${cellOf(points[0]![0])}:${cellOf(points[0]![1])}`
    const cell = cells.get(key)
    if (cell) cell.push(index)
    else cells.set(key, [index])
  })
  return cells
}

/** The line not walked yet that starts where this one ends, the straightest of several */
function following(
  here: readonly Flat[],
  starts: ReadonlyMap<string, readonly number[]>,
  flat: Projected,
  walked: Uint8Array,
): number | undefined {
  const end = here.at(-1)
  const before = here.at(-2)
  if (!end || !before) return undefined
  let best: { index: number; turn: number } | undefined
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const index of starts.get(`${cellOf(end[0]) + dx}:${cellOf(end[1]) + dy}`) ?? []) {
        if (walked[index]) continue
        const [first, second] = flat.tasks[index]!
        if (Math.sqrt(squared(end, first!)) > JOIN_METRES) continue
        const turn = turnBetween(before, end, second!)
        if (!best || turn < best.turn || (turn === best.turn && index < best.index))
          best = { index, turn }
      }
    }
  }
  return best?.index
}

/**
 * The points of all tasks in a k-d tree, from which walked tasks are taken out: each node counts the points left under
 * it, so a search passes over emptied parts and 20 000 tasks stay fast. A node is the middle of its range in `ids`.
 */
class PointTree {
  private readonly xs: number[] = []
  private readonly ys: number[] = []
  private readonly owner: number[] = []
  private readonly ids: Uint32Array
  private readonly left: Uint32Array
  private readonly parent: Int32Array
  /** Per node: the first task in the file that still has a point under it */
  private readonly first: Float64Array
  /** The two parts under each node, -1 for none */
  private readonly kids: readonly [Int32Array, Int32Array]
  /** The node of each point, and whether the point is still there */
  private readonly nodeOf: Uint32Array
  private readonly there: Uint8Array
  private readonly pointsOf: number[][]

  constructor(private readonly flat: Projected) {
    this.pointsOf = flat.tasks.map((points, task) =>
      points.map(([x, y]) => {
        this.xs.push(x)
        this.ys.push(y)
        return this.owner.push(task) - 1
      }),
    )
    const count = this.owner.length
    this.ids = Uint32Array.from({ length: count }, (_, i) => i)
    this.left = new Uint32Array(count)
    this.parent = new Int32Array(count)
    this.first = new Float64Array(count)
    this.kids = [new Int32Array(count), new Int32Array(count)]
    this.nodeOf = new Uint32Array(count)
    this.there = new Uint8Array(count).fill(1)
    this.build(0, count, 0, -1)
  }

  private build(lo: number, hi: number, axis: 0 | 1, parent: number): number {
    if (lo >= hi) return -1
    const node = (lo + hi) >> 1
    this.select(lo, hi - 1, node, axis === 0 ? this.xs : this.ys)
    this.left[node] = hi - lo
    this.parent[node] = parent
    this.nodeOf[this.ids[node]!] = node
    this.kids[0][node] = this.build(lo, node, axis === 0 ? 1 : 0, node)
    this.kids[1][node] = this.build(node + 1, hi, axis === 0 ? 1 : 0, node)
    this.first[node] = this.firstUnder(node)
    return node
  }

  /** `first` of a node from its own point and its two parts */
  private firstUnder(node: number): number {
    const point = this.ids[node]!
    const before = this.kids[0][node]!
    const after = this.kids[1][node]!
    return Math.min(
      this.there[point] ? this.owner[point]! : Infinity,
      before < 0 ? Infinity : this.first[before]!,
      after < 0 ? Infinity : this.first[after]!,
    )
  }

  /** Quickselect: the point at `k` is the one a sort by `values` would put there, smaller ones before it */
  private select(lo: number, hi: number, k: number, values: readonly number[]) {
    const { ids } = this
    while (lo < hi) {
      const pivot = values[ids[(lo + hi) >> 1]!]!
      let i = lo
      let j = hi
      while (i <= j) {
        while (values[ids[i]!]! < pivot) i++
        while (values[ids[j]!]! > pivot) j--
        if (i > j) break
        const swap = ids[i]!
        ids[i++] = ids[j]!
        ids[j--] = swap
      }
      if (k <= j) hi = j
      else if (k >= i) lo = i
      else return
    }
  }

  remove(task: number) {
    for (const point of this.pointsOf[task]!) {
      this.there[point] = 0
      for (let node = this.nodeOf[point]!; node >= 0; node = this.parent[node]!) {
        this.left[node]!--
        this.first[node] = this.firstUnder(node)
      }
    }
  }

  /**
   * The task left that is nearest to any of these points. Equally near (touching at both ends): the one nearer to the
   * last point, which goes on forwards, then the first in the file.
   */
  nearest(from: readonly Flat[]): number | undefined {
    const end = from.at(-1)
    if (!end) return undefined
    let best: { task: number; distance: number; toEnd: number } | undefined
    const toEnd = (task: number) =>
      this.flat.tasks[task]!.reduce(
        (least, point) => Math.min(least, squared(end, point)),
        Infinity,
      )
    const visit = (at: Flat, lo: number, hi: number, axis: 0 | 1) => {
      if (lo >= hi) return
      const node = (lo + hi) >> 1
      if (this.left[node] === 0) return
      // a task at the very end of the line cannot be beaten but by an earlier one in the file: without this, a list with
      // thousands of tasks at one place would look at all of them on every step
      if (best && best.distance === 0 && best.toEnd === 0 && this.first[node]! >= best.task) return
      const point = this.ids[node]!
      const x = this.xs[point]!
      const y = this.ys[point]!
      if (this.there[point]) {
        const task = this.owner[point]!
        const distance = squared(at, [x, y])
        if (!best || distance < best.distance) best = { task, distance, toEnd: toEnd(task) }
        else if (distance === best.distance && task !== best.task) {
          const reach = toEnd(task)
          if (reach < best.toEnd || (reach === best.toEnd && task < best.task))
            best = { task, distance, toEnd: reach }
        }
      }
      const beyond = axis === 0 ? at[0] - x : at[1] - y
      const other = axis === 0 ? 1 : 0
      if (beyond < 0) visit(at, lo, node, other)
      else visit(at, node + 1, hi, other)
      // equal distances are looked at too: they are settled above, not by the shape of the tree
      if (best && beyond * beyond > best.distance) return
      if (beyond < 0) visit(at, node + 1, hi, other)
      else visit(at, lo, node, other)
    }
    // the end first: the next task is mostly there, and then the searches from the other points end early
    for (let i = from.length - 1; i >= 0; i--) visit(from[i]!, 0, this.ids.length, 0)
    return best?.task
  }
}

function pos(coordinate: readonly number[]): Pos {
  return [coordinate[0] ?? 0, coordinate[1] ?? 0]
}

function thin(points: readonly Pos[]): readonly Pos[] {
  if (points.length <= MAX_POINTS) return points
  const step = points.length / MAX_POINTS
  const kept = Array.from({ length: MAX_POINTS }, (_, i) => points[Math.floor(i * step)]!)
  kept.push(points.at(-1)!)
  return kept
}

function squared(a: Flat, b: Flat): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
}

/** How sharply a line turns at `at`, coming from `from` and going to `to`: 0 straight on, π back */
function turnBetween(from: Flat, at: Flat, to: Flat): number {
  const inAngle = Math.atan2(at[1] - from[1], at[0] - from[0])
  const outAngle = Math.atan2(to[1] - at[1], to[0] - at[0])
  const turn = Math.abs(outAngle - inAngle) % (2 * Math.PI)
  return turn > Math.PI ? 2 * Math.PI - turn : turn
}
