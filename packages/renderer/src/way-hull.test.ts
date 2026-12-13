import { describe, expect, it } from 'bun:test'
import type { Feature } from 'geojson'
import { fromPixels, hullLines, needsHull, toPixels, withHulls } from './way-hull'

type Point = [number, number]

/** The smallest distance from q to the polyline */
function distance(q: Point, points: readonly Point[]) {
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const t = Math.max(
      0,
      Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy)),
    )
    best = Math.min(best, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy))
  }
  return best
}

describe('needsHull', () => {
  it('leaves a straight or gently bent way to the gap ring', () => {
    expect(
      needsHull(
        [
          [0, 0],
          [100, 0],
          [200, 0],
        ],
        15,
      ),
    ).toBe(false)
    expect(
      needsHull(
        [
          [0, 0],
          [100, 0],
          [180, 60],
        ],
        15,
      ),
    ).toBe(false)
  })

  it('takes a hairpin and a sharp bend on a short leg', () => {
    expect(
      needsHull(
        [
          [0, 0],
          [200, 0],
          [0, 10],
        ],
        15,
      ),
    ).toBe(true)
    expect(
      needsHull(
        [
          [0, 0],
          [200, 0],
          [190, 20],
        ],
        15,
      ),
    ).toBe(true)
  })

  it('takes two parts of the way that run close beside each other without a sharp node', () => {
    // a long narrow U: three legs, the first and the last 20 px apart, the bends at right angles
    expect(
      needsHull(
        [
          [0, 0],
          [300, 0],
          [300, 20],
          [0, 20],
        ],
        15,
      ),
    ).toBe(true)
    expect(
      needsHull(
        [
          [0, 0],
          [300, 0],
          [300, 200],
          [0, 200],
        ],
        15,
      ),
    ).toBe(false)
  })
})

describe('hullLines', () => {
  const hairpin: Point[] = [
    [0, 0],
    [200, 0],
    [60, 30],
  ]

  it('keeps every line at the radius from the way, none crossing it', () => {
    const lines = hullLines(hairpin, 15)
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines)
      for (const p of line) expect(distance(p, hairpin)).toBeGreaterThan(15 - 1.5)
  })

  it('goes round the ends of the way', () => {
    const lines = hullLines(
      [
        [0, 0],
        [200, 0],
      ],
      15,
    )
    const beyondStart = lines.flat().filter(([x]) => x < -10)
    const beyondEnd = lines.flat().filter(([x]) => x > 210)
    expect(beyondStart.length).toBeGreaterThan(0)
    expect(beyondEnd.length).toBeGreaterThan(0)
  })

  it('draws nothing between the two legs of a tight hairpin', () => {
    // the legs are 10 px apart at the turn: nothing of the hull runs between them there
    const lines = hullLines(
      [
        [0, 0],
        [200, 0],
        [0, 10],
      ],
      15,
    )
    const between = lines.flat().filter(([x, y]) => x > 20 && x < 180 && y > 1 && y < 9)
    expect(between).toEqual([])
  })
})

describe('pixels', () => {
  it('goes there and back', () => {
    const [lon, lat] = fromPixels(toPixels([13.3, 52.6], 18), 18)
    expect(lon).toBeCloseTo(13.3, 9)
    expect(lat).toBeCloseTo(52.6, 9)
  })
})

describe('withHulls', () => {
  const outline = (coordinates: number[][], hover?: boolean): Feature => ({
    type: 'Feature',
    properties: { state: 'outline', cw: 4, ...(hover ? { hover } : {}) },
    geometry: { type: 'LineString', coordinates },
  })

  it('keeps a straight way as it is', () => {
    const straight = outline([
      [13.3, 52.6],
      [13.301, 52.6],
    ])
    expect(withHulls([straight], 19)).toEqual([straight])
  })

  it('replaces a hairpin by its two hull strokes, its hover kept', () => {
    const result = withHulls(
      [
        outline(
          [
            [13.3, 52.6],
            [13.301, 52.6],
            [13.3001, 52.60001],
          ],
          true,
        ),
      ],
      19,
    )
    expect(result.map((f) => f.properties?.state)).toEqual(['outline-hull-edge', 'outline-hull'])
    expect(result.every((f) => f.properties?.hover === true)).toBe(true)
    expect(result[0]!.geometry.type).toBe('MultiLineString')
  })
})

describe('closed ways and long ways', () => {
  it('a wide closed way needs no hull: its first and last segments meet at a node', () => {
    const square: [number, number][] = [
      [0, 0],
      [300, 0],
      [300, 300],
      [0, 300],
      [0, 0],
    ]
    expect(needsHull(square, 15)).toBe(false)
  })

  it('the hull of a hairpin is one line, so the round caps of its pieces do not lie over each other', () => {
    expect(
      hullLines(
        [
          [0, 0],
          [300, 0],
          [0, 20],
        ],
        15,
      ),
    ).toHaveLength(1)
  })

  it('a long way with many nodes is quick, and too long a way keeps its gap ring', () => {
    const coordinates: [number, number][] = []
    for (let i = 0; i < 1000; i++)
      coordinates.push([13.3 + i * 0.00015, 52.5 + Math.sin(i / 7) * 0.00005])
    for (let i = 999; i >= 0; i--) {
      coordinates.push([13.3 + i * 0.00015, 52.50012 + Math.sin(i / 7) * 0.00005])
    }
    const outline: Feature = {
      type: 'Feature',
      properties: { state: 'outline', cw: 4 },
      geometry: { type: 'LineString', coordinates },
    }
    const started = performance.now()
    const atSixteen = withHulls([outline], 16)
    const atTwenty = withHulls([outline], 20)
    expect(performance.now() - started).toBeLessThan(500)
    expect(atSixteen.map((feature) => feature.properties?.state)).toEqual([
      'outline-hull-edge',
      'outline-hull',
    ])
    expect(atTwenty.map((feature) => feature.properties?.state)).toEqual(['outline'])
  })
})
