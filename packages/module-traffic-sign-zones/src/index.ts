// Traffic sign zones (Verkehrszeichen-Zonen) for the zone editor (apps/maid-zones): every road coloured by its role in
// the zone rules of TILDA's traffic sign zone map (tempo, bicycle, living street, pedestrian and parking zones, gaps,
// candidates, assumed zones), the lens with the legend, and an inspector section with hints and the tags that join a
// road to its zone or say it is not part of it. The roles run on the tags of the loaded data; only the optional areas
// (`areas`) are read from TILDA's PMTiles archive, never under automation.
import { defineModule, isAutomated } from '@osm-editor-kit/maid-core'
import type { LensSource } from '@osm-editor-kit/maid-style'
import type { InspectorSectionProps } from '@osm-editor-kit/maid-ui'
import { addProtocol } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { createElement } from 'react'
import { m } from './messages.ts'
import { connectZones } from './shown.ts'
import { isRoad } from './signals.ts'
import { zoneAreasContent } from './ZoneAreasOnMap.tsx'
import { ZonesOnMap } from './ZonesOnMap.tsx'
import { ZonesSection, ZonesSectionWithLens } from './ZonesSection.tsx'

export type TrafficSignZonesOptions = {
  /**
   * The lens choice of the lenses module (`lensChoice`). With it, the zone lines are drawn only while the lens "Traffic
   * sign zones" (`zonesLens`, which the app gives to `lenses({ lenses })`) is the active one. Without it, always.
   */
  lenses?: LensSource
  /**
   * The address of TILDA's PMTiles archive of the zone areas, gaps and candidates (`TILDA_ZONE_AREAS`), drawn under
   * the OSM data while the zone lines show. Absent: no areas, no request.
   */
  areas?: string
  /**
   * Show the section of a road only while the zone lines show, for an editor with another main topic (Maid Bicycle).
   * The zones are then computed only while the map style is on. Default: always.
   */
  sectionWithLens?: boolean
}

/** The zone lines on the map (`map.content`) and the section of a road (`inspector.section`, above the fields) */
export function trafficSignZones(options: TrafficSignZonesOptions = {}) {
  return defineModule({
    id: 'traffic-sign-zones',
    setup(api) {
      if (options.areas !== undefined && !isAutomated()) {
        // the PMTiles protocol of MapLibre: a static of the library, so an imperative call (the data layers module makes
        // the same one; a second call only replaces the loader under the name)
        addProtocol('pmtiles', new Protocol().tile)
        api.register('map.content', {
          id: 'traffic-sign-zone-areas',
          component: zoneAreasContent(options.areas),
        })
      }
      api.register('map.content', { id: 'traffic-sign-zones', component: ZonesOnMap })
      api.register('inspector.section', {
        id: 'traffic-sign-zones',
        title: m.section_title(),
        placement: 'top',
        when: (entity) => entity.type === 'way' && isRoad(entity.tags),
        // with the lens: the section draws its own frame, so that it comes and goes with the lens while a road is selected
        ...(options.sectionWithLens === true
          ? { frame: 'none' as const, component: ZonesSectionWithLens }
          : { component: (props: InspectorSectionProps) => createElement(ZonesSection, props) }),
      })
      return connectZones(options.lenses)
    },
  })
}

export { AREA_COLOURS, AREA_LAYERS, TILDA_ZONE_AREAS } from './areas.ts'
export { zoneCollection, type ZoneLineProperties } from './features.ts'
export { zoneFilters, zoneStreetsFilter, trafficSignsFilter } from './filters.ts'
export {
  applyFix,
  hintsOf,
  joinTags,
  majorityScheme,
  wayRole,
  type Fix,
  type Hint,
} from './hints.ts'
export { ZONE_LAYERS } from './layers.ts'
export { roleLabel, zonesLegend, zonesLens } from './lens.ts'
export {
  analyse,
  analysisOf,
  ROLES,
  type Analysis,
  type GraphEntity,
  type Segment,
  type ZoneRole,
} from './network.ts'
export { ROLE_LOOK } from './roles.ts'
export { ZONES_LENS_ID } from './shown.ts'
export { zoneKeys, zoneSignals, type ZoneSignals } from './signals.ts'
