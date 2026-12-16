/**
 * The zone areas, gaps and candidates of TILDA (`trafficSignZones.sql`), from its public tile server, as the map on
 * osm-verkehrswende.org draws them (tilda-geo, `subcat_trafficSignPositions.const.ts`): a fill per zone class, paler
 * and with a dashed outline where the zone is assumed from a speed limit; gaps in orange, candidates in dark blue.
 * They lie under the zone lines of the loaded roads (layers.ts): the areas show the whole quarter, the lines what to
 * edit. Pure: the layers as data, ZoneAreasOnMap draws them.
 *
 * The tiles hold one layer `trafficSignZones` with `kind` (`zone`, `gap`, `candidate`), `zone_class`, `zone_value` and
 * `zone_source` (`maxspeed` for an assumed zone). TILDA makes the areas nightly, for all of Germany. A tile that is not
 * there (404) draws nothing.
 */
import type { Expression } from './layers.ts'

/** The tiles of the website's map; the app passes them to the module (`areas`). Mapbox Vector Tiles; `….mlt` would be MLT */
export const TILDA_ZONE_AREAS =
  'https://tiles.tilda-geo.de/atlas_generalized_trafficsignzones/{z}/{x}/{y}'

export const AREA_SOURCE = 'traffic-sign-zone-areas'
const SOURCE_LAYER = 'trafficSignZones'
/** TILDA makes the tiles from zoom 9; from 14 on the map enlarges them */
export const MIN_ZOOM = 9
export const MAX_ZOOM = 14

/** The colours of the zone classes on the website's map */
export const AREA_COLOURS = {
  speed: '#60A5FA',
  bicycle: '#16A34A',
  living: '#FEE13A',
  pedestrian: '#8B5CF6',
  parking: '#6B7280',
  gap: '#F97316',
  gapOutline: '#C2410C',
  candidate: '#1D4ED8',
} as const

export type AreaLayer = {
  id: string
  type: 'fill' | 'line'
  source: string
  'source-layer': string
  minzoom: number
  filter: Expression
  paint: Record<string, unknown>
  layout?: Record<string, unknown>
}

const classColour: Expression = [
  'match',
  ['get', 'zone_class'],
  'speed',
  AREA_COLOURS.speed,
  'bicycle',
  AREA_COLOURS.bicycle,
  'living',
  AREA_COLOURS.living,
  'pedestrian',
  AREA_COLOURS.pedestrian,
  AREA_COLOURS.parking,
]
const isAssumed: Expression = ['==', ['get', 'zone_source'], 'maxspeed']
const kindIs = (kind: string): Expression => ['==', ['get', 'kind'], kind]

function layer(
  id: string,
  type: AreaLayer['type'],
  filter: Expression,
  paint: AreaLayer['paint'],
): AreaLayer {
  return {
    id,
    type,
    source: AREA_SOURCE,
    'source-layer': SOURCE_LAYER,
    minzoom: MIN_ZOOM,
    filter,
    paint,
    ...(type === 'line' ? { layout: { 'line-join': 'round' } } : {}),
  }
}

export const AREA_LAYERS: AreaLayer[] = [
  layer('zone-areas-fill', 'fill', kindIs('zone'), {
    'fill-color': classColour,
    'fill-opacity': ['case', isAssumed, 0.11, 0.22],
  }),
  layer('zone-areas-outline', 'line', ['all', kindIs('zone'), ['!', isAssumed]], {
    'line-color': classColour,
    'line-width': 1,
    'line-opacity': 0.8,
  }),
  // a layer of its own: `line-dasharray` cannot follow a property
  layer('zone-areas-outline-assumed', 'line', ['all', kindIs('zone'), isAssumed], {
    'line-color': classColour,
    'line-width': 1,
    'line-opacity': 0.8,
    'line-dasharray': [2, 2],
  }),
  layer('zone-areas-gap-fill', 'fill', kindIs('gap'), {
    'fill-color': AREA_COLOURS.gap,
    'fill-opacity': 0.45,
  }),
  layer('zone-areas-gap-outline', 'line', kindIs('gap'), {
    'line-color': AREA_COLOURS.gapOutline,
    'line-width': 2.5,
  }),
  layer('zone-areas-candidate-fill', 'fill', kindIs('candidate'), {
    'fill-color': AREA_COLOURS.candidate,
    'fill-opacity': 0.15,
  }),
  layer('zone-areas-candidate-outline', 'line', kindIs('candidate'), {
    'line-color': AREA_COLOURS.candidate,
    'line-width': 1.5,
    'line-dasharray': [1, 1],
  }),
]
