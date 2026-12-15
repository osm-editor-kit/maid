import { SELECTION_COLOUR } from '@osm-editor-kit/maid-renderer'
import { Layer, Source } from 'react-map-gl/maplibre'
import type { ImageryProviderId } from './state.ts'
import { useHoveredPhoto } from './street-imagery-store.ts'
import { usePhotosInView } from './view.ts'

/** The source and the layer of the mark; the browser check reads them */
export const PHOTO_HOVER_ID = 'photo-hover'

/**
 * The mark of the photo a click would open: a thin ring in the hover colour of the map's features, around the photo's
 * place. The same one wherever the pointer is on the photo (dot, ring, cone), for flat and 360° photos. It is a source of
 * its own with one point, so a move over many photos does not load the source of all photos again.
 */
export function PhotoHover({ providers }: { providers: readonly ImageryProviderId[] }) {
  const hovered = useHoveredPhoto()
  // the layers' own queries, read here: no request. The photo's place is exact, also when its cone was hit.
  const photos = usePhotosInView(providers)
  const photo =
    hovered &&
    photos.find(
      (item) => item.photoId === hovered.photoId && item.providerId === hovered.providerId,
    )
  const data = {
    type: 'FeatureCollection' as const,
    features: photo
      ? [
          {
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: photo.lngLat },
            properties: { photoId: photo.photoId },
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
          // outside the ring of a 360° photo (9.5 px) and the marker of the open photo (8 px); smaller with the dots
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 5, 17, 10.5],
          'circle-color': SELECTION_COLOUR,
          'circle-opacity': 0.2,
          'circle-stroke-color': SELECTION_COLOUR,
          'circle-stroke-width': 2,
        }}
      />
    </Source>
  )
}
