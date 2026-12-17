import type { Point2 } from './field-overlay'

type Viewport = { width: number; height: number }

/**
 * Below this share of its visible length, the summed direction of a way says little (a loop, a U): the longest visible
 * segment gives the heading instead.
 */
const WEAK_DIRECTION = 0.3

/**
 * The main direction of the visible part of a way on screen, in degrees clockwise from the screen's up (0 is up, 90
 * is right), in the way's drawing direction. `points` are the way's nodes on screen, in order; each segment is clipped
 * to the viewport (clipToViewport), so only what the person sees counts. The direction is the sum of
 * the visible segments (their length weighs them); when that sum is short against the visible length (a loop, a U
 * turn) the longest visible segment decides. Undefined when nothing of the way is visible.
 */
export function visibleHeading(points: readonly Point2[], viewport: Viewport, closed: boolean) {
  if (points.length < 2) return undefined
  let sumX = 0
  let sumY = 0
  let total = 0
  let longest: { dx: number; dy: number; length: number } | undefined
  const count = closed ? points.length : points.length - 1
  for (let i = 0; i < count; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    const range = clipToViewport(a, b, viewport)
    if (!range) continue
    const share = range[1] - range[0]
    const dx = (b[0] - a[0]) * share
    const dy = (b[1] - a[1]) * share
    const length = Math.hypot(dx, dy)
    if (length === 0) continue
    sumX += dx
    sumY += dy
    total += length
    if (!longest || length > longest.length) longest = { dx, dy, length }
  }
  if (!longest) return undefined
  const strong = Math.hypot(sumX, sumY) >= total * WEAK_DIRECTION
  const [dx, dy] = strong ? [sumX, sumY] : [longest.dx, longest.dy]
  // screen y grows downwards: up is -y
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI
  return (degrees + 360) % 360
}

/** Liang-Barsky: the parameters (0..1) of the part of segment a-b inside the viewport, or undefined */
function clipToViewport(a: Point2, b: Point2, viewport: Viewport): [number, number] | undefined {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const p = [-dx, dx, -dy, dy]
  const q = [a[0], viewport.width - a[0], a[1], viewport.height - a[1]]
  let t0 = 0
  let t1 = 1
  for (let i = 0; i < 4; i++) {
    const pi = p[i]!
    const qi = q[i]!
    if (pi === 0) {
      if (qi < 0) return undefined
      continue
    }
    const r = qi / pi
    if (pi < 0) {
      if (r > t1) return undefined
      if (r > t0) t0 = r
    } else {
      if (r < t0) return undefined
      if (r < t1) t1 = r
    }
  }
  return [t0, t1]
}
