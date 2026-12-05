/**
 * The filters of the zone editor: the streets a zone is made of and the traffic signs editable, everything else as
 * context (read-only) or hidden, so the map shows what the zones need. A person can change them in the filter panel as
 * in any Maid.
 */
import { defaultFilters, type Filter, type FilterState } from '@osm-editor-kit/maid-filters'
import { m } from './messages.ts'
import { isPublicService } from './signals.ts'

/** The streets a zone can be made of: the residential-type roads of signals.ts GAP_HIGHWAYS, and public service roads */
export const ZONE_STREET_HIGHWAYS = [
  'residential',
  'living_street',
  'pedestrian',
  'unclassified',
  'road',
]

/** iD's categories in the zone editor: main roads are the borders of zones, read-only; most of the rest hidden */
const ZONE_FILTER_STATES: Record<string, FilterState> = {
  points: 'hidden',
  traffic_roads: 'readonly',
  service_roads: 'readonly',
  paths: 'hidden',
  area_highway: 'hidden',
  buildings: 'readonly',
  building_parts: 'hidden',
  indoor: 'hidden',
  landuse: 'hidden',
  boundaries: 'hidden',
  water: 'readonly',
  rail: 'readonly',
  pistes: 'hidden',
  aerialways: 'hidden',
  power: 'hidden',
  past_future: 'hidden',
  address_points: 'hidden',
  shops: 'hidden',
  others: 'hidden',
}

/** The streets of zones, public service roads included (no driveways): editable, decided before any category */
export const zoneStreetsFilter: Filter = {
  id: 'zone_streets',
  get label() {
    return m.filter_zone_streets()
  },
  match: (tags) => ZONE_STREET_HIGHWAYS.includes(tags.highway ?? '') || isPublicService(tags),
  geometry: ['line', 'area'],
  state: 'editable',
}

/** Traffic signs as points or on the road (a zone sign marks where a zone starts): editable */
export const trafficSignsFilter: Filter = {
  id: 'traffic_signs',
  get label() {
    return m.filter_traffic_signs()
  },
  match: [{ traffic_sign: '*' }, { highway: 'traffic_signals' }],
  geometry: ['point', 'vertex'],
  state: 'editable',
}

export const zoneFilters: Filter[] = [
  zoneStreetsFilter,
  trafficSignsFilter,
  ...defaultFilters.map((filter) => ({
    ...filter,
    state: ZONE_FILTER_STATES[filter.id] ?? filter.state,
  })),
]
