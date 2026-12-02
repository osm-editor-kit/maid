import type { Filter } from '@osm-editor-kit/maid-filters'
import { m } from '@osm-editor-kit/maid-i18n'

/**
 * The names of the filters Maid ships (`defaultFilters` of the filters package), by filter id. The filters package has
 * no texts of its own, so the name is made here, when it is shown, from iD's `feature.<id>.description` words.
 */
const NAMES: Readonly<Record<string, (() => string) | undefined>> = {
  past_future: () => m.ui_filter_name_past_future(),
  address_points: () => m.ui_filter_name_address_points(),
  building_parts: () => m.ui_filter_name_building_parts(),
  indoor: () => m.ui_filter_name_indoor(),
  pistes: () => m.ui_filter_name_pistes(),
  aerialways: () => m.ui_filter_name_aerialways(),
  power: () => m.ui_filter_name_power(),
  water: () => m.ui_filter_name_water(),
  traffic_roads: () => m.ui_filter_name_traffic_roads(),
  service_roads: () => m.ui_filter_name_service_roads(),
  paths: () => m.ui_filter_name_paths(),
  area_highway: () => m.ui_filter_name_area_highway(),
  rail: () => m.ui_filter_name_rail(),
  buildings: () => m.ui_filter_name_buildings(),
  boundaries: () => m.ui_filter_name_boundaries(),
  landuse: () => m.ui_filter_name_landuse(),
  shops: () => m.ui_filter_name_shops(),
  points: () => m.ui_filter_name_points(),
  others: () => m.ui_filter_name_others(),
}

/**
 * The name of a filter in the language of the page: the translation of a filter Maid ships, else the filter's own
 * `label` (a filter that an app or a module adds says its words itself, as a getter if it has them in several languages).
 */
export function filterLabel(filter: Pick<Filter, 'id' | 'label'>): string {
  return NAMES[filter.id]?.() ?? filter.label
}
