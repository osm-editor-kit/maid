/**
 * TILDA's zone areas under the OSM data (areas.ts), while the lens is on. Not under automation: the archive is on
 * tilda-geo.de, and an automated run loads nothing from outside (AGENTS.md, core rule 1).
 */
import { isAutomated } from '@osm-editor-kit/maid-core'
import type { MapContentProps } from '@osm-editor-kit/maid-renderer'
import { Layer, Source, type LayerProps } from 'react-map-gl/maplibre'
import { AREA_LAYERS, AREA_SOURCE, type AreaLayer } from './areas.ts'
import { useZonesShown } from './shown.ts'

/** The layers as react-map-gl takes them (the expressions are checked by the layer tests) */
function toLayerProps(layer: AreaLayer): LayerProps {
  return layer as unknown as LayerProps
}

/** The map content for one archive address */
export function zoneAreasContent(url: string) {
  return function ZoneAreasOnMap({ belowOsm }: MapContentProps) {
    const shown = useZonesShown()
    if (!shown || isAutomated()) return null
    return (
      <Source id={AREA_SOURCE} type="vector" url={`pmtiles://${url}`}>
        {AREA_LAYERS.map((layer) => (
          <Layer key={layer.id} beforeId={belowOsm} {...toLayerProps(layer)} />
        ))}
      </Source>
    )
  }
}
