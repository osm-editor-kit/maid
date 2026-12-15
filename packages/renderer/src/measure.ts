/**
 * The measuring tape of the width fields: the distance between two clicks on the ground, in metres,
 * and the features that draw it on the map while the second click is not yet there (layers.ts
 * measure-casing, measure-line and measure-label). The engine (engine.ts startMeasure) puts the
 * features into the highlight source and writes the distance into the field.
 *
 * Pure: no MapLibre here. The distance is on the ground, from longitude and latitude, so it does
 * not depend on the zoom or on Mercator units.
 *
 * How the tool works, for people who use it and for the code that changes it: the width field's
 * "Measure on the map" button starts a measure (engine.startMeasure). Two clicks on the map set its
 * ends; Escape or the button again cancels. While it runs the map shows no field overlay (the width
 * band is taken away, drawnFieldOverlay), and the magnifier of the shell (MeasureLoupe) follows the
 * pointer: a lens of 160 px with the background imagery 3 times larger, its crosshair on the point a
 * click would set, and the tape from the first click drawn in the lens. The engine's measure channel
 * (subscribeMeasure, measureSpots) tells the magnifier about each move; nothing else re-reads.
 */
import type { Feature, LineString, Point } from 'geojson'
import type { LonLat } from './field-overlay'

/** The mean radius of the earth in metres (IUGG), for the great-circle distance */
const EARTH_RADIUS = 6371008.8

/** The great-circle distance between two places on the ground, in metres */
export function distanceMetres(a: LonLat, b: LonLat) {
  const toRadians = Math.PI / 180
  const dLat = (b[1] - a[1]) * toRadians
  const dLon = (b[0] - a[0]) * toRadians
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * toRadians) * Math.cos(b[1] * toRadians) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The length of a path in metres: the great-circle distances of its legs, added up */
export function pathLengthMetres(points: readonly LonLat[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distanceMetres(points[i - 1]!, points[i]!)
  return total
}

/**
 * The area of a ring in square metres, on the same sphere as `distanceMetres` (Chamberlain and Duquette's
 * spherical polygon formula). The ring may be open or closed; the winding does not matter. The sign is dropped.
 */
export function ringAreaMetres(ring: readonly LonLat[]) {
  const toRadians = Math.PI / 180
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    let dLon = (b[0] - a[0]) * toRadians
    // a leg over the antimeridian takes the short way
    if (dLon > Math.PI) dLon -= 2 * Math.PI
    else if (dLon < -Math.PI) dLon += 2 * Math.PI
    sum += dLon * (2 + Math.sin(a[1] * toRadians) + Math.sin(b[1] * toRadians))
  }
  return Math.abs((sum * EARTH_RADIUS * EARTH_RADIUS) / 2)
}

/**
 * A distance as the value of a width tag: one decimal, and no trailing ".0" ("3.4", "3", "12.5").
 * Metres, as OSM's width tag takes them.
 */
export function formatMetres(metres: number) {
  return String(Math.round(metres * 10) / 10)
}

/**
 * The features that show a measure from `start` to `end` while the second click is not made: a
 * line between the two, and its distance as a label ("3.4 m") at the middle of the line.
 */
export function measureFeatures(start: LonLat, end: LonLat) {
  const line: Feature<LineString> = {
    type: 'Feature',
    properties: { id: 'measure-line', state: 'measure-line' },
    geometry: { type: 'LineString', coordinates: [start, end] },
  }
  const label: Feature<Point> = {
    type: 'Feature',
    properties: {
      id: 'measure-label',
      state: 'measure-label',
      label: `${formatMetres(distanceMetres(start, end))} m`,
    },
    geometry: {
      type: 'Point',
      coordinates: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
    },
  }
  return [line, label]
}
