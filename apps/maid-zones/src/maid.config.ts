import { canBeArea, lazyPresets, type MaidModule } from '@osm-editor-kit/maid-core'
/**
 * What this editor is: the modules it is made of, one per line so that one can be commented out.
 * The run-time settings (scene, live data, ...) come from the URL and are read once, in the shell's config.ts.
 *
 * Maid Zones: an editor for the zones of German traffic signs (tempo 30, 20 and 10 zones, bicycle zones, living
 * streets, pedestrian and parking zones). Every road is coloured by its role in the zone rules of TILDA's traffic sign
 * zone map on osm-verkehrswende.org, so the streets that miss a zone tag stand out; a section on a selected road says
 * what to add. The filters show the streets of zones and the traffic signs, main roads read-only, the rest hidden.
 */
import { dataLayers } from '@osm-editor-kit/maid-module-data-layers'
import { imagery } from '@osm-editor-kit/maid-module-imagery'
import { lensChoice, lenses } from '@osm-editor-kit/maid-module-lenses'
import { maxspeed } from '@osm-editor-kit/maid-module-maxspeed'
import { notes } from '@osm-editor-kit/maid-module-notes'
import { streetImagery } from '@osm-editor-kit/maid-module-street-imagery'
import { tasks } from '@osm-editor-kit/maid-module-tasks'
import {
  TILDA_ZONE_AREAS,
  trafficSignZones,
  zoneFilters,
  zonesLens,
  ZONES_LENS_ID,
} from '@osm-editor-kit/maid-module-traffic-sign-zones'
import { trafficSigns } from '@osm-editor-kit/maid-module-traffic-signs'
import { wayTable } from '@osm-editor-kit/maid-module-way-table'
import { defaultOperations, pointToArea } from '@osm-editor-kit/maid-operations'
import { operations } from '@osm-editor-kit/maid-renderer'
import {
  type AppConfig,
  type Bbox,
  type Config,
  elementInfo,
  fixtureBounds,
  relations,
  sceneBounds,
  validation,
  presetTranslations,
} from '@osm-editor-kit/maid-shell'
import { defaultRules } from '@osm-editor-kit/maid-validation'
import dense from '../../../fixtures/dense.meta.json'
import medium from '../../../fixtures/medium.meta.json'
import small from '../../../fixtures/small.meta.json'
import zonesScene from '../../../fixtures/zones.meta.json'
import { mapillaryToken } from '../../mapillary-token.ts'
import { version } from '../package.json'
import favicon from './brand/favicon.svg'
import logo from './brand/logo.svg'

/**
 * Extent of each fixture, from its meta file. The casts stay on purpose: JSON imports as number[], not
 * as the four-number tuple, and the committed fixtures are trusted, so no runtime check is needed.
 */
const BBOX: Record<string, Bbox> = {
  small: small.bbox as Bbox,
  medium: medium.bbox as Bbox,
  dense: dense.bbox as Bbox,
  zones: zonesScene.bbox as Bbox,
}

// the imagery module, made once
const background = imagery()

function editorConfig(config: Config) {
  /**
   * The presets of this editor, made after the first picture (see presets.ts, which holds the data and the changes, so
   * that they are a chunk of their own that is not read before the map exists), in German when the visit is German.
   */
  const presets = lazyPresets(() =>
    Promise.all([import('./presets'), presetTranslations()]).then(([module, localized]) =>
      module.makePresets(localized),
    ),
  )
  const bbox = fixtureBounds(config, BBOX)
  const modules: MaidModule[] = [
    // private task lists: a GeoJSON file of features to check, the progress in this browser (ADR 0013, ADR 0016)
    tasks(),
    // inspector section "Element": id, version and upload state of the selected object
    elementInfo(),
    // the edit menu: reverse, split, merge, straighten, square, make round, disconnect, extract
    operations([...defaultOperations, pointToArea({ canBeArea: canBeArea(presets) })]),
    // inspector sections "Members" and "Relations": what a relation contains, what a feature is in
    relations(),
    // checks what was changed here: inspector section and dock view "Issues"
    validation({ rules: defaultRules }),
    // top bar "Background": aerial imagery and overlays under the OSM data
    background,
    // top bar "Data layers": GeoJSON, PMTiles and vector tiles to look at next to the OSM data (the zone areas of
    // TILDA's map as PMTiles, by a link with `data=`)
    dataLayers(),
    // top bar "Map style": "Standard: Traffic sign zones" is this editor's standard, on at the first visit
    lenses({ lenses: [zonesLens], editorDefault: ZONES_LENS_ID }),
    // the zone lines on the map while that lens is on, and the section "Traffic sign zones" on a road with hints
    trafficSignZones({ lenses: lensChoice, areas: TILDA_ZONE_AREAS }),
    // inspector field "Speed limit" on roads: every maxspeed key and the kind of limit (sign, zone 30, bicycle zone)
    maxspeed(),
    // inspector field "Traffic Sign" on roads and paths, with the German signs (274.1 marks where a zone starts)
    trafficSigns({ country: 'DE' }),
    // top bar and dock "Photos": street-level photos, for the zone signs; Mapillary uses apps/mapillary-token.ts
    streetImagery({ mapillaryToken: mapillaryToken() }),
    // dock "Way table": the selected way next to the ways before and after it, tag by tag: how the zone is tagged
    wayTable(),
    // top bar and dock "Notes": OSM notes from the same API as the data, read-only, shown from zoom 12 as in iD
    notes({ apiUrl: config.apiUrl }),
  ]
  // dashed outline around the area the fixture covers
  if (bbox) modules.push(sceneBounds({ bbox }))
  return { modules, presets, filters: zoneFilters }
}

/** The app: its name, its login to OpenStreetMap and its development server, and the editor above */
export const app: AppConfig = {
  id: 'maid-zones',
  brand: { name: 'Maid Zones', detail: 'Traffic sign zones', logo, favicon },
  version,
  // German unless the URL (`?lang=`), the stored choice or the browser names a language: the zones are German signs
  defaultLocale: 'de',
  osm: {
    servers: ['osm', 'dev'],
    clientId: import.meta.env.VITE_OSM_CLIENT_ID || undefined,
    devClientId: import.meta.env.VITE_OSM_DEV_CLIENT_ID || undefined,
    loginOrigin: 'http://127.0.0.1:5185',
    envFile: 'apps/maid-zones/.env.local',
  },
  editor: editorConfig,
}
