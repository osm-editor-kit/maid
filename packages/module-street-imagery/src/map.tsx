import {
  buildMapFeatureLayerFilter,
  featureSourceId,
  MAP_FEATURE_COLOR,
  parseIsoDateStartMs,
  signGroupFilter,
  VIEWFIELD_MIN_ZOOM,
  type ProviderId,
} from '@osm-editor-kit/street-imagery'
import {
  SelectedMapFeatureLayer,
  StreetLevelImagerySourcesAndLayers,
  useViewerBearing,
  useViewerHfov,
  useSelectedMapillaryFeature,
  useViewerLngLat,
} from '@osm-editor-kit/street-imagery-react'
import { useEffect } from 'react'
import { Layer, useMap, type MapRef } from 'react-map-gl/maplibre'
import { photoColorExpression } from './colors.ts'
import { withoutPanoDisks } from './pano-ring.ts'
import { PanoRings } from './pano-rings.tsx'
import { PhotoHover } from './photo-hover.tsx'
import type { PhotoHit } from './photo-pick.ts'
import { useOpenPhoto, useShownPhotos } from './shown.ts'
import { SIGN_ICONS_LAYER_ID, useSignIcons } from './sign-icons.ts'
import { activeProviders, photoTypesOf, SIGNS_ID, signsActive } from './state.ts'
import {
  AUTOMATED,
  MADE_UP_SIGNS,
  NO_MAP_PHOTOS,
  streetImageryActions,
  useMapillaryToken,
  useColorBy,
  useSelectedSign,
  useSignGroups,
  useStreetImageryActions,
} from './street-imagery-store.ts'
import { refOf } from './url.ts'
import { MAP_ID, MIN_ZOOM, useMapView } from './view.ts'

export { MAP_ID } from './view.ts'

/** Lets the viewer move the map to the photo it shows. */
function useEaseBridge(mapRef: MapRef | undefined) {
  const { setEaseTo } = useStreetImageryActions()
  useEffect(
    function registerEaseTo() {
      const map = mapRef?.getMap()
      if (!map) return
      setEaseTo((lng, lat) => {
        map.easeTo({ center: [lng, lat] })
      })
      return () => {
        setEaseTo(null)
      }
    },
    [mapRef, setEaseTo],
  )
}

/**
 * The photos on the map (the providers that are switched on), the view cone of the photo open in
 * the viewer, Mapillary's traffic signs and the selected one. Drawn above the OSM data; the click on a photo is decided by
 * `photoAtPointer` (photo-pick.ts).
 * The box is snapped to the photo tiles (view.ts), so the package's queries are keyed per tile list.
 */
export function StreetImageryLayers() {
  const mapRef = useMap()[MAP_ID]
  const shown = useShownPhotos(false)
  const token = useMapillaryToken()
  const { photo: openPhoto } = useOpenPhoto(shown.providers)
  const { zoom, bbox } = useMapView(mapRef)
  const colorBy = useColorBy()
  useEaseBridge(mapRef)
  const bearing = useViewerBearing()
  const hfov = useViewerHfov()
  const lngLat = useViewerLngLat()
  const signGroups = useSignGroups()
  const selectedSign = useSelectedSign()
  // an automated browser shows only a check's made-up signs (made-up-photos.ts), and loads no icons for them
  const signsOn = AUTOMATED
    ? MADE_UP_SIGNS && shown.providers.includes(SIGNS_ID)
    : signsActive(shown.providers, token, AUTOMATED)
  const photoProviders = activeProviders(shown.providers, token, NO_MAP_PHOTOS)
  const providers: ProviderId[] = [...photoProviders, ...(signsOn ? ([SIGNS_ID] as const) : [])]
  // the package caches the function per choice, so its identity is stable while the groups stay the same. No group
  // chosen shows every sign, as all of them do (the Radnetz fork's rule)
  const signFilter = signGroups.length === 0 ? undefined : signGroupFilter(signGroups)
  const sign = useSelectedMapillaryFeature({
    featureId: selectedSign,
    shownPhotoId: openPhoto?.providerId === 'mapillary' ? openPhoto.photoId : null,
    minCapturedAt: shown.date.from ? parseIsoDateStartMs(shown.date.from) : null,
  })
  useSignIcons(mapRef, signsOn && !AUTOMATED)
  const photoColor = photoColorExpression(colorBy)

  // the queries of the package run on the shell's query client (mount.tsx), which provides them to the map content
  return (
    <>
      <StreetLevelImagerySourcesAndLayers
        providers={providers}
        bbox={bbox}
        zoom={zoom}
        filter={{
          photoTypes: photoTypesOf(shown.kind),
          date: shown.date,
          mapFeatureValue: signFilter,
        }}
        options={{
          minZoom: MIN_ZOOM,
          // its 360° disks are replaced by our rings (pano-ring.ts)
          photoCircleColor: zoom >= VIEWFIELD_MIN_ZOOM ? withoutPanoDisks(photoColor) : photoColor,
          mapFeatureCircleColor: MAP_FEATURE_COLOR,
          selectedPhoto: openPhoto,
          showSelectionHighlight: true,
          showViewCone: true,
          viewerPov: { bearing, hfov, lngLat },
        }}
      />
      <PanoRings providers={photoProviders} color={photoColor} openPhoto={openPhoto ?? null} />
      {signsOn && (
        // The signs' icons (iD's and Rapid's sprite source) over the package's dots, on the package's source. The
        // dot stays under an icon that is missing (sign-icons.ts).
        <Layer
          id={SIGN_ICONS_LAYER_ID}
          type="symbol"
          source={featureSourceId(SIGNS_ID)}
          filter={buildMapFeatureLayerFilter(shown.date)}
          layout={{
            'icon-image': ['get', 'value'],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.6, 18, 1],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
      )}
      <PhotoHover providers={photoProviders} signsOn={signsOn} />
      {selectedSign !== null && (
        <SelectedMapFeatureLayer
          data={sign.data}
          shownImage={sign.shownImage}
          providers={providers}
          bbox={bbox}
          zoom={zoom}
        />
      )}
    </>
  )
}

/** Marks what `photoAtPointer` gave on the map; null marks nothing */
export function hoverPhotoHit(hit: PhotoHit | null) {
  streetImageryActions.hover(hit)
}

/**
 * Opens what `photoAtPointer` gave for a click at `lngLat`: a photo in the viewer, or a sign with its photos. The click
 * then selects no OSM feature.
 */
export function openPhotoHit(hit: PhotoHit, lngLat: { lng: number; lat: number }) {
  if (hit.kind === 'sign') {
    streetImageryActions.selectSign(hit.signId)
    return
  }
  const photo = {
    providerId: hit.providerId,
    photoId: hit.photoId,
    sequenceId: hit.sequenceId,
    capturedAt: null,
    isPano: null,
    heading: null,
    lngLat: [lngLat.lng, lngLat.lat] as [number, number],
  }
  const ref = refOf(photo)
  if (ref === null) return
  // the photo is seeded in its query, so it opens without a request; the viewer loads the date, the type and the
  // exact position of the photo. A photo chosen on the map is no longer one of the selected sign.
  streetImageryActions.selectSign(null)
  streetImageryActions.showPhoto(ref, photo)
}
