import { SELECTION_COLOUR } from '@osm-editor-kit/maid-renderer'
import { useProviderMapFeatures } from '@osm-editor-kit/street-imagery-react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { SIGNS_ID, type ImageryProviderId } from './state.ts'
import { useHovered } from './street-imagery-store.ts'
import { MIN_ZOOM, useMapView, usePhotosInView } from './view.ts'

/** The source and the layer of the mark; the browser check reads them */
const PHOTO_HOVER_ID = 'photo-hover'

/**
 * The mark of the photo or the traffic sign a click would open: a thin ring in the hover colour of the map's features,
 * around its place. The same one wherever the pointer is on a photo (dot, ring, cone), for flat and 360° photos; larger
 * around a sign's icon. It is a source of its own with one point, so a move over many photos does not load the source of
 * all photos again.
 */
export function PhotoHover({
  providers,
  signsOn,
}: {
  providers: readonly ImageryProviderId[]
  signsOn: boolean
}) {
  const hovered = useHovered()
  // the layers' own queries, read here: no request. The place is exact, also when a photo's cone was hit.
  const photos = usePhotosInView(providers)
  const { zoom, bbox } = useMapView()
  const signs = useProviderMapFeatures(SIGNS_ID, signsOn ? bbox : null, zoom, { minZoom: MIN_ZOOM })
  const lngLat =
    hovered?.kind === 'sign'
      ? signs.data?.find((sign) => sign.featureId === hovered.signId)?.lngLat
      : hovered &&
        photos.find(
          (photo) => photo.photoId === hovered.photoId && photo.providerId === hovered.providerId,
        )?.lngLat
  const data = {
    type: 'FeatureCollection' as const,
    features:
      hovered && lngLat
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: lngLat },
              properties: {
                kind: hovered.kind,
                id: hovered.kind === 'sign' ? hovered.signId : hovered.photoId,
              },
            },
          ]
        : [],
  }
  return (
    <Source id={PHOTO_HOVER_ID} type="geojson" data={data}>
      <Layer
        id={PHOTO_HOVER_ID}
        type="circle"
        paint={{
          // A photo: outside the ring of a 360° photo (9.5 px) and the marker of the open photo (8 px), smaller with the
          // dots. A sign: around its icon (28 px wide from zoom 18 on, 17 px at 15)
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13,
            ['case', ['==', ['get', 'kind'], 'sign'], 11, 5],
            15,
            ['case', ['==', ['get', 'kind'], 'sign'], 11, 7.75],
            17,
            ['case', ['==', ['get', 'kind'], 'sign'], 15, 10.5],
            18,
            ['case', ['==', ['get', 'kind'], 'sign'], 17, 10.5],
          ],
          'circle-color': SELECTION_COLOUR,
          'circle-opacity': 0.2,
          'circle-stroke-color': SELECTION_COLOUR,
          'circle-stroke-width': 2,
        }}
      />
    </Source>
  )
}
