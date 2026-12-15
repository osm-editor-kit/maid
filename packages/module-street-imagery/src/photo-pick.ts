/**
 * Which photo the pointer is on, and whether the photo or a feature of the map under it takes the click. One rule for
 * the click and for the hover (MapView), so what is marked is what a click picks.
 *
 * The order, top first:
 * 1. a traffic sign, and the dot of a photo: they are small, and a photo that lies on a road is reached there;
 * 2. notes, markers of modules and the features of the map;
 * 3. what surrounds a photo: the ring of a 360° photo, the cone of a flat one and the package's invisible target (10 px
 *    around the dot). Over a road they are the road's: a click that meant the road would else open another photo and lose
 *    the one that is open. Over open ground they still pick the photo: nothing else is meant there, and the dot alone is
 *    small to hit, above all with a finger.
 */
import {
  photoLayerId,
  photoTargetLayerId,
  viewfieldLayerId,
  type ProviderId,
} from '@osm-editor-kit/street-imagery'
import { queryStreetImageryFeatures } from '@osm-editor-kit/street-imagery-react'
import type { Map as MapLibreMap, MapGeoJSONFeature } from 'maplibre-gl'
import { SIGN_ICONS_LAYER_ID } from './sign-icons.ts'
import { onPin, pinScale } from './sign-pin.ts'
import { IMAGERY_PROVIDER_IDS } from './state.ts'

type Point = { x: number; y: number }

/** What the pointer is on: a traffic sign or a photo */
export type PhotoHit =
  | { kind: 'sign'; signId: string }
  | { kind: 'photo'; providerId: ProviderId; photoId: string; sequenceId: string | null }

/** Whether both are the same photo or the same sign, or both nothing */
export function sameHit(a: PhotoHit | null, b: PhotoHit | null) {
  if (a === null || b === null) return a === b
  if (a.kind === 'sign') return b.kind === 'sign' && a.signId === b.signId
  return b.kind === 'photo' && a.photoId === b.photoId && a.providerId === b.providerId
}

/**
 * Pixels around a photo's dot (4 px, 6 in the open photo's sequence) that still are the dot. A finger gets more, but not
 * the package's 10 px: the photos of a sequence are about 25 px apart at zoom 19, and the road between them must stay free.
 */
const DOT_TOLERANCE = { mouse: 1, touch: 4 } as const

const DOT_LAYERS = IMAGERY_PROVIDER_IDS.map(photoLayerId)
const AROUND_LAYERS = [
  ...IMAGERY_PROVIDER_IDS.map(photoTargetLayerId),
  ...IMAGERY_PROVIDER_IDS.map(viewfieldLayerId),
]

/** A provider's layers are in the style only while it is shown, so the style is asked, not a list of providers */
function queryLayers(map: MapLibreMap, at: Point, tolerance: number, ids: readonly string[]) {
  const layers = ids.filter((id) => map.getLayer(id) !== undefined)
  if (layers.length === 0) return []
  return map.queryRenderedFeatures(
    [
      [at.x - tolerance, at.y - tolerance],
      [at.x + tolerance, at.y + tolerance],
    ],
    { layers },
  )
}

function photoOf(features: MapGeoJSONFeature[]): PhotoHit | null {
  const hit = queryStreetImageryFeatures({ features }).find(
    (item) => item.kind === 'photo' && item.photoId !== undefined,
  )
  if (!hit?.photoId) return null
  return {
    kind: 'photo',
    providerId: hit.providerId,
    photoId: hit.photoId,
    sequenceId: hit.sequenceId ?? null,
  }
}

/** How far a feature of a point layer is from a place on the screen, in px */
function offsetFrom(map: MapLibreMap, feature: MapGeoJSONFeature, at: Point): Point {
  if (feature.geometry.type !== 'Point') return { x: Infinity, y: Infinity }
  const [lng = 0, lat = 0] = feature.geometry.coordinates
  const { x, y } = map.project([lng, lat])
  return { x: at.x - x, y: at.y - y }
}

/** The sign on whose pin the place is (sign-pin.ts) */
function signAt(map: MapLibreMap, at: Point): PhotoHit | null {
  const signs = queryLayers(map, at, 0, [SIGN_ICONS_LAYER_ID])
  if (signs.length === 0) return null
  const scale = pinScale(map.getZoom())
  const id = signs
    .filter((feature) => {
      const { x, y } = offsetFrom(map, feature, at)
      return onPin(x, y, scale)
    })
    .map((feature) => feature.properties.featureId as unknown)
    .find((value) => typeof value === 'string' || typeof value === 'number')
  return id === undefined ? null : { kind: 'sign', signId: String(id) }
}

/** The photo whose dot is at the place; the nearest one where the tolerance reaches several */
function dotAt(map: MapLibreMap, at: Point, touch: boolean): PhotoHit | null {
  const dots = queryLayers(map, at, touch ? DOT_TOLERANCE.touch : DOT_TOLERANCE.mouse, DOT_LAYERS)
  if (dots.length < 2) return photoOf(dots)
  const distance = (feature: MapGeoJSONFeature) => {
    const { x, y } = offsetFrom(map, feature, at)
    return Math.hypot(x, y)
  }
  return photoOf(dots.toSorted((a, b) => distance(a) - distance(b)))
}

/**
 * The photo in whose ring, cone or target the place is. The package's large disk of a 360° photo is still on the map,
 * without a colour (pano-rings.tsx), and does not count; the visible ring lies within the target.
 */
function aroundAt(map: MapLibreMap, at: Point): PhotoHit | null {
  return photoOf(
    queryLayers(map, at, 0, AROUND_LAYERS).filter(
      (feature) => feature.layer.type !== 'fill' || feature.properties.isPano !== true,
    ),
  )
}

/**
 * The photo or sign that takes the pointer at a screen place, or null when it is the map's. `mapTakes`: something of the
 * map answers a click there (a feature, also a read-only one, a note, a module's marker).
 */
export function photoAtPointer(
  map: MapLibreMap,
  at: Point,
  { mapTakes, touch }: { mapTakes: boolean; touch: boolean },
): PhotoHit | null {
  return signAt(map, at) ?? dotAt(map, at, touch) ?? (mapTakes ? null : aroundAt(map, at))
}
