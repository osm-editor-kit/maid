/**
 * TILDA's zone areas under the OSM data (areas.ts), while the lens is on. Not under automation: the tiles are on
 * tilda-geo.de, and an automated run loads nothing from outside (AGENTS.md, core rule 1).
 */
import { isAutomated, tileEncodingOfUrl } from '@osm-editor-kit/maid-core'
import type { MapContentProps } from '@osm-editor-kit/maid-renderer'
import { Layer, Source, type LayerProps } from 'react-map-gl/maplibre'
import { AREA_LAYERS, AREA_SOURCE, MAX_ZOOM, MIN_ZOOM, type AreaLayer } from './areas.ts'
import { useZonesShown } from './shown.ts'

/** The layers as react-map-gl takes them (the expressions are checked by the layer tests) */
function toLayerProps(layer: AreaLayer): LayerProps {
  return layer as unknown as LayerProps
}

/** The map content for one tile address: Mapbox Vector Tiles, or MapLibre Tiles when it ends in `.mlt` */
export function zoneAreasContent(url: string) {
  const tiles = [url]
  const encoding = tileEncodingOfUrl(url)
  return function ZoneAreasOnMap({ belowOsm }: MapContentProps) {
    const shown = useZonesShown()
    if (!shown || isAutomated()) return null
    return (
      <Source
        id={AREA_SOURCE}
        type="vector"
        tiles={tiles}
        encoding={encoding}
        minzoom={MIN_ZOOM}
        maxzoom={MAX_ZOOM}
        attribution='<a href="https://tilda-geo.de">tilda-geo.de</a>'
      >
        {AREA_LAYERS.map((layer) => (
          <Layer key={layer.id} beforeId={belowOsm} {...toLayerProps(layer)} />
        ))}
      </Source>
    )
  }
}
