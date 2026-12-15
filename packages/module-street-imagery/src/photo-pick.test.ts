import { describe, expect, test } from 'bun:test'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { photoAtPointer, sameHit, type PhotoHit } from './photo-pick.ts'
import { SIGN_ICONS_LAYER_ID } from './sign-icons.ts'

/** A feature drawn in a layer, hit within `reach` px of `at` (a circle's radius, a disk's, an icon's half size) */
type Drawn = {
  layer: string
  type: 'circle' | 'fill' | 'symbol'
  at: [number, number]
  reach: number
  properties: Record<string, unknown>
}

/** A map whose coordinates are its pixels, with the layers of `drawn` in its style, the last one on top */
function mapWith(drawn: Drawn[]) {
  return {
    getLayer: (id: string) => (drawn.some((item) => item.layer === id) ? { id } : undefined),
    getZoom: () => 18,
    project: ([x, y]: [number, number]) => ({ x, y }),
    queryRenderedFeatures: (
      [[west, north], [east, south]]: [[number, number], [number, number]],
      { layers }: { layers: string[] },
    ) =>
      drawn
        .filter(({ layer, at: [x, y], reach }) => {
          const dx = Math.max(west - x, 0, x - east)
          const dy = Math.max(north - y, 0, y - south)
          return layers.includes(layer) && Math.hypot(dx, dy) <= reach
        })
        .toReversed()
        .map(({ layer, type, at, properties }) => ({
          layer: { id: layer, type },
          geometry: { type: 'Point', coordinates: at },
          properties,
        })),
  } as unknown as MapLibreMap
}

/** The layers of one photo, as the package draws them: view shape, invisible target, dot */
function photo(photoId: string, at: [number, number], isPano: boolean): Drawn[] {
  const properties = { photoId, sequenceId: 's', isPano }
  return [
    { layer: 'viewfields-mapillary', type: 'fill', at, reach: 20, properties },
    { layer: 'photo-targets-mapillary', type: 'circle', at, reach: 10, properties },
    { layer: 'photos-mapillary', type: 'circle', at, reach: 4, properties },
  ]
}

const pick = (drawn: Drawn[], x: number, mapTakes: boolean, touch = false, y = 0) => {
  const hit = photoAtPointer(mapWith(drawn), { x, y }, { mapTakes, touch })
  return hit && (hit.kind === 'sign' ? `sign ${hit.signId}` : hit.photoId)
}

describe('photoAtPointer', () => {
  const pano = photo('pano', [0, 0], true)
  const flat = photo('flat', [0, 0], false)

  test('the dot of a photo comes before a road under it', () => {
    expect(pick(pano, 0, true)).toBe('pano')
    expect(pick(flat, 4, true)).toBe('flat')
  })

  test('the ring and the cone are the road’s where they lie on one', () => {
    expect(pick(pano, 8, true)).toBeNull()
    expect(pick(flat, 8, true)).toBeNull()
    expect(pick(flat, 15, true)).toBeNull()
  })

  test('the ring and the cone pick the photo where nothing else is', () => {
    expect(pick(pano, 8, false)).toBe('pano')
    expect(pick(flat, 15, false)).toBe('flat')
  })

  test('the package’s large disk of a 360° photo, which is not seen, picks nothing', () => {
    expect(pick(pano, 15, false)).toBeNull()
  })

  test('a finger gets more around the dot than the mouse, but not the whole ring', () => {
    expect(pick(pano, 7, true)).toBeNull()
    expect(pick(pano, 7, true, true)).toBe('pano')
    expect(pick(pano, 9, true, true)).toBeNull()
  })

  test('of two dots in reach, the nearer one', () => {
    const two = [...photo('near', [0, 0], true), ...photo('on-top', [12, 0], true)]
    expect(pick(two, 5, true, true)).toBe('near')
  })

  test('a traffic sign comes before the dot of a photo and a road', () => {
    const sign: Drawn = {
      layer: SIGN_ICONS_LAYER_ID,
      type: 'symbol',
      at: [0, 0],
      reach: 40,
      properties: { featureId: 42 },
    }
    expect(pick([...pano, sign], 0, true)).toBe('sign 42')
    expect(pick([...pano, sign], 12, true, false, -20)).toBe('sign 42')
    // beside the tip, in the box of the icon: the road
    expect(pick([sign], 11, true, false, -2)).toBeNull()
  })

  test('without photo layers on the map the pointer is the map’s', () => {
    expect(pick([], 0, false)).toBeNull()
  })
})

describe('sameHit', () => {
  const photo: PhotoHit = { kind: 'photo', providerId: 'mapillary', photoId: '1', sequenceId: null }
  const sign: PhotoHit = { kind: 'sign', signId: '1' }

  test('the same photo, the same sign, and nothing twice', () => {
    expect(sameHit(photo, { ...photo })).toBe(true)
    expect(sameHit(sign, { ...sign })).toBe(true)
    expect(sameHit(null, null)).toBe(true)
  })

  test('a sign and a photo with the same id are two things, and so are two providers', () => {
    expect(sameHit(photo, sign)).toBe(false)
    expect(sameHit(sign, photo)).toBe(false)
    expect(sameHit(photo, { ...photo, providerId: 'panoramax' })).toBe(false)
    expect(sameHit(photo, null)).toBe(false)
  })
})
