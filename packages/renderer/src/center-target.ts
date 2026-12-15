/**
 * Where the camera goes to centre one feature (the way table's step to another way): the zoom and the centre, as a
 * pure function of the feature's box and the visible map. Web Mercator at MapLibre's 512 px tiles, like the map.
 */
import type { Bounds } from './related'

/** The most the view zooms out to make a way fit (MapLibre zoom levels) */
export const CENTER_MAX_ZOOM_OUT = 1
/** The space kept free around the way, in px, on every side */
export const CENTER_PADDING = 40
/** A move of less than this many px at the same zoom is not made: the way is centred already */
const CENTER_TOLERANCE_PX = 3

export type CenterInput = {
  /** West, south, east, north in degrees */
  readonly bounds: Bounds
  /** lon, lat of the way's first node: the centre when the way does not fit */
  readonly start: readonly [number, number]
  /** The map's size in px: the part of the screen the map has (the sidebar and the dock are not in it) */
  readonly viewport: { readonly width: number; readonly height: number }
  readonly zoom: number
  readonly center: readonly [number, number]
  /** The turn of the map in degrees */
  readonly bearing?: number
  /** The lowest zoom to zoom out to: below it the map loads no OSM data */
  readonly minZoom?: number
}

export type CenterTarget = {
  readonly center: readonly [number, number]
  readonly zoom: number
  /** Why: `fits` kept the zoom, `zoomed-out` needed less zoom, `start` is a way too long for the limit */
  readonly kind: 'fits' | 'zoomed-out' | 'start'
}

const mercatorX = (lon: number) => (lon + 180) / 360
const mercatorY = (lat: number) => {
  const sin = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180)
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)
}
const lonOf = (x: number) => x * 360 - 180
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI

/**
 * The zoom and centre to show a way centred, or undefined when it is centred at this zoom already. The zoom stays
 * when the way fits in the map with the padding. When it does not, the zoom drops as far as the way needs, up to
 * CENTER_MAX_ZOOM_OUT levels and never below `minZoom`; a longer way keeps the zoom and its start is the centre (the rest runs off the screen).
 */
export function centerTarget(input: CenterInput): CenterTarget | undefined {
  const { bounds, start, viewport, zoom, center, bearing = 0, minZoom = 0 } = input
  const [west, south, east, north] = bounds
  const world = 512 * 2 ** zoom
  const boxWidth = (mercatorX(east) - mercatorX(west)) * world
  const boxHeight = (mercatorY(south) - mercatorY(north)) * world
  // a turned map shows the box turned: the box around it is what has to fit
  const radians = (bearing * Math.PI) / 180
  const width = Math.abs(Math.cos(radians)) * boxWidth + Math.abs(Math.sin(radians)) * boxHeight
  const height = Math.abs(Math.sin(radians)) * boxWidth + Math.abs(Math.cos(radians)) * boxHeight
  const room = {
    width: Math.max(1, viewport.width - 2 * CENTER_PADDING),
    height: Math.max(1, viewport.height - 2 * CENTER_PADDING),
  }
  const scale = Math.min(room.width / Math.max(width, 1e-9), room.height / Math.max(height, 1e-9))
  const middle: readonly [number, number] = [
    lonOf((mercatorX(west) + mercatorX(east)) / 2),
    latOf((mercatorY(south) + mercatorY(north)) / 2),
  ]
  let target: CenterTarget
  if (scale >= 1) target = { center: middle, zoom, kind: 'fits' }
  else if (Math.log2(1 / scale) <= CENTER_MAX_ZOOM_OUT && zoom + Math.log2(scale) >= minZoom)
    target = { center: middle, zoom: zoom + Math.log2(scale), kind: 'zoomed-out' }
  else target = { center: start, zoom, kind: 'start' }
  if (target.zoom === zoom) {
    const dx = (mercatorX(target.center[0]) - mercatorX(center[0])) * world
    const dy = (mercatorY(target.center[1]) - mercatorY(center[1])) * world
    if (Math.hypot(dx, dy) < CENTER_TOLERANCE_PX) return undefined
  }
  return target
}
