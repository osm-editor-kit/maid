import { useProviderMapFeatures } from '@osm-editor-kit/street-imagery-react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { PIN_SELECTED_IMAGE } from './sign-icons.ts'
import { pinMarkLayout } from './sign-layout.ts'
import { SIGNS_ID } from './state.ts'
import { MIN_ZOOM, useMapView } from './view.ts'

const SELECTED_SIGN_ID = 'selected-sign'

/**
 * The line around the pin of the selected sign, in the colour of the open photo. `loadedAt` is its place from the
 * request for its photos, for a sign that the map does not draw now (a filter, or the layer switched off).
 */
export function SelectedSign({
  signId,
  signsOn,
  loadedAt,
}: {
  signId: string
  signsOn: boolean
  loadedAt: [number, number] | undefined
}) {
  const { zoom, bbox } = useMapView()
  const signs = useProviderMapFeatures(SIGNS_ID, signsOn ? bbox : null, zoom, { minZoom: MIN_ZOOM })
  const lngLat = signs.data?.find((sign) => sign.featureId === signId)?.lngLat ?? loadedAt
  if (!lngLat) return null
  return (
    <Source
      id={SELECTED_SIGN_ID}
      type="geojson"
      data={{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: lngLat },
        properties: { signId },
      }}
    >
      <Layer id={SELECTED_SIGN_ID} type="symbol" layout={pinMarkLayout(PIN_SELECTED_IMAGE)} />
    </Source>
  )
}
