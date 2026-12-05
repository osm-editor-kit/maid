// Traffic sign zones (Verkehrszeichen-Zonen) for the zone editor (apps/maid-zones): every road coloured by its role in
// the zone rules of TILDA's traffic sign zone map (tempo, bicycle, living street, pedestrian and parking zones, gaps,
// candidates, assumed zones), the lens with the legend, and an inspector section with hints and the tags that join a
// road to its zone or say it is not part of it. No network request: everything runs on the tags of the loaded data.
import { defineModule } from '@osm-editor-kit/maid-core'
import type { LensSource } from '@osm-editor-kit/maid-style'
import { createElement } from 'react'
import { m } from './messages.ts'
import { connectZones } from './shown.ts'
import { isRoad } from './signals.ts'
import { ZonesOnMap } from './ZonesOnMap.tsx'
import { ZonesSection } from './ZonesSection.tsx'

export type TrafficSignZonesOptions = {
  /**
   * The lens choice of the lenses module (`lensChoice`). With it, the zone lines are drawn only while the lens "Traffic
   * sign zones" (`zonesLens`, which the app gives to `lenses({ lenses })`) is the active one. Without it, always.
   */
  lenses?: LensSource
}

/** The zone lines on the map (`map.content`) and the section of a road (`inspector.section`, above the fields) */
export function trafficSignZones(options: TrafficSignZonesOptions = {}) {
  return defineModule({
    id: 'traffic-sign-zones',
    setup(api) {
      api.register('map.content', { id: 'traffic-sign-zones', component: ZonesOnMap })
      api.register('inspector.section', {
        id: 'traffic-sign-zones',
        title: m.section_title(),
        placement: 'top',
        when: (entity) => entity.type === 'way' && isRoad(entity.tags),
        component: (props) => createElement(ZonesSection, props),
      })
      return connectZones(options.lenses)
    },
  })
}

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
