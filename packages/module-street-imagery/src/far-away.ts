/**
 * When the open photo is so far from the map that it no longer belongs to what the person looks at: then it closes
 * (Tobias, 2026-12-02: a jump in a task list, a search result or a long pan). Pure: no map, no store.
 *
 * The rule: the photo is far when it lies outside the visible map box widened by the box's own width and height on
 * each side (three views across), and at least by `MIN_MARGIN_METRES`. Checked after a move ends, so a pan of up to a
 * screen, or zooming out, keeps it open; a jump to another street of a task list or a search result is many screens
 * away at editing zooms and closes it. The floor keeps the photo open when the person zooms far in near it, where a
 * view is only a hundred metres or so across.
 */

/** The map's visible box as [west, south, east, north] in degrees, as `LngLatBounds` gives it (getWest, getSouth, getEast, getNorth) */
export type ViewBox = readonly [west: number, south: number, east: number, north: number]

/** The least widening on each side, in metres: a street or two around the photo (chosen by hand, not measured) */
export const MIN_MARGIN_METRES = 300

/** Metres per degree of latitude (and of longitude at the equator) */
const METRES_PER_DEGREE = 111_320

/** The widened box: by its own size on each side, at least by `minMetres` */
export function widenedBox(view: ViewBox, minMetres = MIN_MARGIN_METRES): ViewBox {
  const [west, south, east, north] = view
  const midLat = (south + north) / 2
  const cosLat = Math.max(Math.cos((midLat * Math.PI) / 180), 0.01)
  const padLng = Math.max(east - west, minMetres / (METRES_PER_DEGREE * cosLat))
  const padLat = Math.max(north - south, minMetres / METRES_PER_DEGREE)
  return [west - padLng, Math.max(south - padLat, -90), east + padLng, Math.min(north + padLat, 90)]
}

/**
 * Whether a photo at `lngLat` is far from the map's view (see the file comment). The view's longitudes may run past
 * ±180 (MapLibre does not wrap them); the photo counts in any of its copies around the world.
 */
export function isFarFromView(lngLat: readonly [number, number], view: ViewBox): boolean {
  const [west, south, east, north] = widenedBox(view)
  const [lng, lat] = lngLat
  if (lat < south || lat > north) return true
  if (east - west >= 360) return false
  return ![lng - 360, lng, lng + 360].some((copy) => copy >= west && copy <= east)
}
