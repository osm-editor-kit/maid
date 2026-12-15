import {
  photoSourceId,
  photoTargetLayerId,
  VIEWFIELD_MIN_ZOOM,
} from '@osm-editor-kit/street-imagery'
import type { NormalizedPhoto } from '@osm-editor-kit/street-imagery'
import type { DataDrivenPropertyValueSpecification } from 'maplibre-gl'
import { Layer } from 'react-map-gl/maplibre'
import { ringFilter, ringPaint } from './pano-ring.ts'
import type { ImageryProviderId } from './state.ts'

/**
 * The rings of the 360° photos, under the photo dots of their provider. After the package's layers in the tree: they
 * use its source, which holds the photos that pass the filters.
 */
export function PanoRings({
  providers,
  color,
  openPhoto,
}: {
  providers: readonly ImageryProviderId[]
  color: DataDrivenPropertyValueSpecification<string>
  openPhoto: NormalizedPhoto | null
}) {
  return providers.map((id) => (
    <Layer
      key={id}
      id={`pano-rings-${id}`}
      type="circle"
      source={photoSourceId(id)}
      minzoom={VIEWFIELD_MIN_ZOOM}
      beforeId={photoTargetLayerId(id)}
      filter={ringFilter(openPhoto?.providerId === id ? openPhoto.photoId : null)}
      paint={ringPaint(color, openPhoto?.sequenceId ?? null)}
    />
  ))
}
