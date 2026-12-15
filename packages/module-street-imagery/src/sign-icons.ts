/**
 * The icons of Mapillary's traffic signs on the map: one SVG per sign value from the sprite source iD and Rapid use
 * (`@rapideditor/mapillary_sprite_source`, MIT), loaded when MapLibre first misses the image of a value
 * (`styleimagemissing`) and drawn on a black pin (sign-pin.ts). The package draws signs as dots only (it shows the
 * icons in its own HTML).
 *
 * Imperative MapLibre calls (`addImage`, the event) on purpose: an image per value, only for the values in view, is
 * not something react-map-gl declares (AGENTS.md, stack).
 */
import { isAutomated } from '@osm-editor-kit/maid-core'
import { SELECTION_COLOUR } from '@osm-editor-kit/maid-renderer'
import { mapillaryIconUrl } from '@osm-editor-kit/street-imagery'
import { SELECTION_COLOR } from '@osm-editor-kit/street-imagery-react'
import type { Map as MapLibreMap, MapStyleImageMissingEvent } from 'maplibre-gl'
import { useEffect } from 'react'
import type { MapRef } from 'react-map-gl/maplibre'
import { madeUpSignIcon } from './made-up-photos.ts'
import { PIN_PIXEL_RATIO, pinImage, pinMarkImage } from './sign-pin.ts'

/** The symbol layer of the pins; the package's dots under them have no colour (map.tsx) */
export const SIGN_ICONS_LAYER_ID = 'maid-mapillary-sign-icons'

/** The images of the marks around a pin: under the pointer, and the selected sign (added before they are named) */
export const PIN_HOVER_IMAGE = 'maid-sign-pin-hover'
export const PIN_SELECTED_IMAGE = 'maid-sign-pin-selected'

/** A Mapillary value (`regulatory--maximum-speed-limit-30--g1`): the images the module answers for */
export function isSignImageId(id: string) {
  return /^[a-z-]+--[a-z0-9-]+--[a-z0-9-]+$/.test(id)
}

/** Adds an image under its name, in place of one that is there */
function putImage(map: MapLibreMap, id: string, image: ImageData | undefined) {
  if (!image) return
  if (map.hasImage(id)) map.removeImage(id)
  map.addImage(id, image, { pixelRatio: PIN_PIXEL_RATIO })
}

/** Puts a sign's SVG on its pin; the pin without a sign stays when it does not load */
function loadIcon(map: MapLibreMap, id: string) {
  const url = isAutomated() ? madeUpSignIcon(id) : mapillaryIconUrl(id)
  if (url === undefined) return
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.onload = () => {
    // the map may have been removed meanwhile (a new style, the editor closed)
    if (map.style) putImage(map, id, pinImage(image))
  }
  image.src = url
}

/**
 * Loads a sign's icon when the map first misses it, while the signs are shown. An image is asked for once per value
 * and page: one that loads stays in the map's images, one that does not is a pin without a sign.
 */
export function useSignIcons(mapRef: MapRef | undefined, on: boolean) {
  useEffect(
    function loadMissingSignIcons() {
      const map = mapRef?.getMap()
      if (!map || !on) return
      const asked = new Set<string>()
      const addMarks = () => {
        putImage(map, PIN_HOVER_IMAGE, pinMarkImage(SELECTION_COLOUR))
        putImage(map, PIN_SELECTED_IMAGE, pinMarkImage(SELECTION_COLOR))
      }
      // a new style has none of the images
      const restart = () => {
        asked.clear()
        addMarks()
      }
      const missing = (event: MapStyleImageMissingEvent) => {
        const { id } = event
        if (!isSignImageId(id) || asked.has(id)) return
        asked.add(id)
        // Until the icon is loaded, and for a value without one, the pin says that a sign is there. An image added in
        // this event does not reach the tile that asked: MapLibre notes what the tile needs only afterwards.
        setTimeout(() => {
          if (!map.style) return
          putImage(map, id, pinImage())
          loadIcon(map, id)
        })
      }
      addMarks()
      map.on('style.load', restart)
      map.on('styleimagemissing', missing)
      return () => {
        map.off('style.load', restart)
        map.off('styleimagemissing', missing)
      }
    },
    [mapRef, on],
  )
}
