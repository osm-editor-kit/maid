import { describe, expect, test } from 'bun:test'
import type { Feature, Polygon } from 'geojson'
import {
  drawnFieldOverlay,
  fieldOverlayFeatures,
  formatMetres,
  type FieldOverlay,
  offsetLine,
  type LonLat,
  requestedOverlay,
  withOverlayRequest,
} from './field-overlay'
import { RING_EDGE_WIDTH, ringRadii } from './way-hull'

describe('offsetLine', () => {
  test('a positive distance is left of the direction (north up)', () => {
    // travelling east, left is north: y grows
    const [a, b] = offsetLine(
      [
        [0, 0],
        [10, 0],
      ],
      2,
    )
    expect(a).toEqual([0, 2])
    expect(b).toEqual([10, 2])
  })

  test('a negative distance is right of the direction', () => {
    const [a] = offsetLine(
      [
        [0, 0],
        [10, 0],
      ],
      -2,
    )
    expect(a).toEqual([0, -2])
  })
})

describe('fieldOverlayFeatures: side', () => {
  const line: LonLat[] = [
    [13.4, 52.5],
    [13.41, 52.5],
  ]

  test('one line for a side, tagged with the side', () => {
    const features = fieldOverlayFeatures({ kind: 'side', side: 'left' }, line)
    expect(features.map((f) => f.properties?.state)).toEqual(['field-side'])
    expect(features[0]?.properties?.side).toBe('left')
  })

  test('both sides give two lines', () => {
    const features = fieldOverlayFeatures({ kind: 'side', side: 'both' }, line)
    expect(features.map((f) => f.properties?.side)).toEqual(['left', 'right'])
  })

  test('a bent way and a loop have their side too', () => {
    const corner: LonLat[] = [
      [13.4, 52.5],
      [13.405, 52.5],
      [13.405, 52.505],
      [13.4, 52.5],
    ]
    const features = fieldOverlayFeatures({ kind: 'side', side: 'left' }, corner)
    expect(features).toHaveLength(1)
  })

  test('the side line lies outside the selection ring, further out on a wide road', () => {
    const offsetOf = (casing: number) =>
      fieldOverlayFeatures({ kind: 'side', side: 'left' }, line, casing)[0]?.properties?.off
    for (const casing of [0, 8, 18, 22])
      expect(offsetOf(casing)).toBeGreaterThan(ringRadii(casing).edge + RING_EDGE_WIDTH / 2 + 3)
    expect(offsetOf(22)).toBeGreaterThan(offsetOf(8))
  })
})

describe('overlay requests', () => {
  const right: FieldOverlay = { kind: 'side', side: 'right' }
  const left: FieldOverlay = { kind: 'side', side: 'left' }

  test("a section that takes away its own leaves the focused field's overlay", () => {
    let requests = withOverlayRequest({}, 'fields', right)
    requests = withOverlayRequest(requests, 'other', left)
    expect(requestedOverlay(requests)).toBe(left)
    requests = withOverlayRequest(requests, 'other', null)
    expect(requestedOverlay(requests)).toBe(right)
    expect(requestedOverlay(withOverlayRequest(requests, 'fields', null))).toBeNull()
  })

  test("the field list's request goes over a focused cell's and gives it back when it ends", () => {
    let requests = withOverlayRequest({}, 'other', left)
    requests = withOverlayRequest(requests, 'fields', right)
    expect(requestedOverlay(requests)).toBe(right)
    requests = withOverlayRequest(requests, 'fields', null)
    expect(requestedOverlay(requests)).toBe(left)
  })
})

describe('fieldOverlayFeatures: width band', () => {
  // 0.001 degree of latitude is about 111 m; the line runs north, so "left" is west
  const line: LonLat[] = [
    [13.4, 52.5],
    [13.4, 52.501],
  ]

  function ringOf(feature: Feature | undefined): LonLat[] {
    const polygon = feature?.geometry as Polygon | undefined
    return (polygon?.coordinates[0] ?? []) as LonLat[]
  }

  /** Metres between two lon/lat points at this latitude */
  function metresApart(a: LonLat, b: LonLat) {
    const dy = (b[1] - a[1]) * 111195
    const dx = (b[0] - a[0]) * 111195 * Math.cos((52.5 * Math.PI) / 180)
    return Math.hypot(dx, dy)
  }

  test('a centred band is as wide as the metres given, on the ground', () => {
    const features = fieldOverlayFeatures({ kind: 'width', metres: 10 }, line)
    const ring = ringOf(features.find((f) => f.properties?.id === 'field-band-way'))
    // across a northward way the band runs east-west: its extent is the width, centred on the way
    const xs = ring.map((p) => p[0])
    expect(metresApart([Math.min(...xs), 52.5], [Math.max(...xs), 52.5])).toBeCloseTo(10, 0)
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(13.4, 6)
  })

  test('a side band starts at the road edge and lies on that side', () => {
    const features = fieldOverlayFeatures(
      { kind: 'width', metres: 2, side: 'left', offsetMetres: 4 },
      line,
    )
    const ring = ringOf(features.find((f) => f.properties?.id === 'field-band-left'))
    // left of a northward way is west: every point is west of the way, between 4 and 6 m away
    const offsets = ring.map((p) => metresApart([13.4, 52.5], [p[0], 52.5]))
    expect(Math.min(...offsets)).toBeGreaterThan(3.9)
    expect(Math.max(...offsets)).toBeLessThan(6.1)
    expect(ring.every((p) => p[0] < 13.4)).toBe(true)
  })

  test('both sides give one band each, and a label on each', () => {
    const features = fieldOverlayFeatures(
      { kind: 'width', metres: 1.5, side: 'both', offsetMetres: 3 },
      line,
    )
    expect(features.filter((f) => f.properties?.state === 'field-band')).toHaveLength(2)
    expect(features.filter((f) => f.properties?.state === 'field-label')).toHaveLength(2)
  })

  test('the label is the width unless one is given', () => {
    const [, label] = fieldOverlayFeatures({ kind: 'width', metres: 3.5 }, line)
    expect(label?.properties?.label).toBe('3.5 m')
    const [, named] = fieldOverlayFeatures({ kind: 'width', metres: 3.5, label: 'custom' }, line)
    expect(named?.properties?.label).toBe('custom')
  })

  test('no width or a line with one point gives nothing', () => {
    expect(fieldOverlayFeatures({ kind: 'width', metres: 0 }, line)).toEqual([])
    expect(fieldOverlayFeatures({ kind: 'width', metres: 2 }, [line[0]!])).toEqual([])
  })
})

describe('formatMetres', () => {
  test('rounds to centimetres and drops trailing zeros', () => {
    expect(formatMetres(3.5)).toBe('3.5 m')
    expect(formatMetres(2)).toBe('2 m')
    expect(formatMetres(1.234)).toBe('1.23 m')
  })
})

describe('drawnFieldOverlay', () => {
  const band: FieldOverlay = { kind: 'width', metres: 3.5 }

  test('the overlay is drawn when no measure is under way', () => {
    expect(drawnFieldOverlay(band, false)).toBe(band)
    expect(drawnFieldOverlay(null, false)).toBeNull()
  })

  test('nothing is drawn while a measure is under way, whatever the field asked for', () => {
    expect(drawnFieldOverlay(band, true)).toBeNull()
    expect(drawnFieldOverlay({ kind: 'side', side: 'left' }, true)).toBeNull()
    expect(drawnFieldOverlay(null, true)).toBeNull()
  })
})

describe('fieldOverlayFeatures: cones', () => {
  test('the cones of a node are not on a way: no features from the way builder', () => {
    const line: LonLat[] = [
      [0, 0],
      [0.001, 0],
    ]

    expect(
      fieldOverlayFeatures({ kind: 'cones', key: 'direction', value: 'forward' }, line),
    ).toEqual([])
  })
})
