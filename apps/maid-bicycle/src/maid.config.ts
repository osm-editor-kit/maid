import { canBeArea, lazyPresets, type MaidModule } from '@osm-editor-kit/maid-core'
/**
 * What this editor is: the modules it is made of, one per line so that one can be commented out.
 * The run-time settings (scene, live data, ...) come from the URL and are read once, in the shell's config.ts.
 */
import { defaultFilters } from '@osm-editor-kit/maid-filters'
import {
  BIKE_LENS_ID,
  bikeInfrastructure,
  bikeInfrastructureLens,
} from '@osm-editor-kit/maid-module-bike-infrastructure'
import { dataLayers } from '@osm-editor-kit/maid-module-data-layers'
import { imagery } from '@osm-editor-kit/maid-module-imagery'
import { lensChoice, lenses } from '@osm-editor-kit/maid-module-lenses'
import { maxspeed } from '@osm-editor-kit/maid-module-maxspeed'
import { notes } from '@osm-editor-kit/maid-module-notes'
import { osmChange } from '@osm-editor-kit/maid-module-osmchange'
import { reroute } from '@osm-editor-kit/maid-module-reroute'
import { sidepaths } from '@osm-editor-kit/maid-module-sidepaths'
import { streetImagery } from '@osm-editor-kit/maid-module-street-imagery'
import { surface } from '@osm-editor-kit/maid-module-surface'
import { tasks } from '@osm-editor-kit/maid-module-tasks'
import { sidepathDirectionRule, tilda, tildaTagRules } from '@osm-editor-kit/maid-module-tilda'
import {
  TILDA_ZONE_AREAS,
  trafficSignZones,
  zonesLens,
} from '@osm-editor-kit/maid-module-traffic-sign-zones'
import { trafficSigns } from '@osm-editor-kit/maid-module-traffic-signs'
import {
  turnRestrictionRules,
  turnRestrictions,
} from '@osm-editor-kit/maid-module-turn-restrictions'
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
}

/**
 * The presets of this editor, made after the first picture: the tagging schema's with what modules add to them
 * (see presets.ts, which holds the data and the changes, so that they are a chunk of their own that is not read
 * before the map exists). Until they are there, pins and vertices have no icon and the inspector waits.
 */
const presets = lazyPresets(() =>
  Promise.all([import('./presets'), presetTranslations()]).then(([module, localized]) =>
    module.makePresets(localized),
  ),
)

/** infra3D's Berlin project; its box also covers a rim of Brandenburg, where the link opens no image */
const INFRA3D_BERLIN = {
  uid: 'ec2428b7-8e49-4d93-80a0-edfec6da1cf3',
  label: 'infra3D Berlin',
  bbox: [13.08, 52.33, 13.77, 52.68] as [number, number, number, number],
}

// the imagery module, made once
const background = imagery()

function editorConfig(config: Config) {
  const bbox = fixtureBounds(config, BBOX)
  const modules: MaidModule[] = [
    // private task lists: a GeoJSON file of features to check, the progress in this browser (ADR 0013, ADR 0016)
    tasks(),
    // inspector section "Element": id, version and upload state of the selected object
    elementInfo(),
    // the edit menu: reverse, split, merge, straighten, square, make round, disconnect, extract
    // plus "Turn into an area" for a point whose type can also be mapped as an area (a playground)
    operations([...defaultOperations, pointToArea({ canBeArea: canBeArea(presets) })]),
    // inspector sections "Members" and "Relations": what a relation contains, what a feature is in
    relations(),
    // checks what was changed here: inspector section and dock view "Issues"
    // (indoor and levels, with their rules, are in apps/maid-indoor)
    validation({
      rules: [...defaultRules, ...turnRestrictionRules, tildaTagRules(), sidepathDirectionRule],
    }),
    turnRestrictions(),
    // top bar "Background": aerial imagery and overlays under the OSM data
    background,
    // top bar "Data layers": GeoJSON, PMTiles and vector tiles to look at next to the OSM data
    dataLayers(),
    // top bar "Map style": lenses that recolour the map for one theme (surface, lit, max speed); "Standard: Bicycle
    // infrastructure" is this editor's own style (the infrastructure below, everything else dimmed), listed under Maid
    // standard and on at the first visit. Maid standard looks like iD, with no bicycle infrastructure.
    lenses({
      lenses: [bikeInfrastructureLens, zonesLens],
      editorDefault: BIKE_LENS_ID,
    }),
    // the editor's own style: the bicycle infrastructure as TILDA classifies it, blue for bicycles alone and pink
    // where it is shared with people on foot, drawn over iD's style only while the lens "Bicycle infrastructure" is on
    bikeInfrastructure({ lenses: lensChoice }),
    // the map style "Traffic sign zones": roads by their role in tempo, bicycle and other zones, TILDA's zone areas under
    // them, and a section with hints on a road, all only while that style is on (Maid Zones has it as its standard)
    trafficSignZones({ lenses: lensChoice, areas: TILDA_ZONE_AREAS, sectionWithLens: true }),
    // top bar and dock "Photos": street-level photos; Mapillary uses the token of apps/mapillary-token.ts. The panel's
    // "Open this place in": Mapillary, Panoramax, and infra3D in Berlin (Berlin's own street imagery, login needed),
    // with TILDA's project and box (tilda-geo `imageryLinks.const.ts`)
    streetImagery({ mapillaryToken: mapillaryToken(), infra3dProjects: [INFRA3D_BERLIN] }),
    // inspector field "Surface and smoothness" on roads and paths: a photo per value, bundled, no network
    surface(),
    // inspector section "TILDA bike infrastructure" on highways: TILDA's category per side, the open question,
    // "Change to" with the tags to apply, and the checklist of the Radnetz Berlin dataset (@tilda-geo packages)
    tilda(),
    // inspector field "Speed limit" on roads: every maxspeed key, the week as bars, rules with weekday buttons,
    // reason and kind of limit, and a clean-up of old spellings (@osm-editor-kit/maid-maxspeed)
    maxspeed(),
    // inspector field "Traffic Sign" on roads and paths (what makes this app differ from apps/maid)
    trafficSigns({ country: 'DE' }),
    // top bar and dock "Notes": OSM notes from the same API as the data, read-only, shown from zoom 12 as in iD
    notes({ apiUrl: config.apiUrl }),
    // dock "Way table": the selected way next to the ways before and after it, tag by tag, editable
    wayTable(),
    // inspector section "Reroute" on a bicycle or hiking route: click two points, the route runs over the loaded ways
    reroute(),
    // edit menu "Move sidewalk tags to the … sidewalk": a road with sidewalk:left=separate gives its remaining
    // sidewalk:left:* tags to the separate way on that side (as the iD fork iD-Radnetz does for TILDA)
    sidepaths(),
    // account menu "Load changes from a file…": an osmChange file (Go Map!!, JOSM) merged with the current data,
    // reviewed in the dock, applied as one undo step and uploaded with the normal save
    osmChange({ apiUrl: config.apiUrl }),
  ]
  // dashed outline around the area the fixture covers
  if (bbox) modules.push(sceneBounds({ bbox }))
  return {
    modules,
    presets,
    // to use the example changes, replace the line above with this one (see preset-changes.example.ts):
    filters: defaultFilters,
  }
}

/** The app: its name, its login to OpenStreetMap and its development server, and the editor above */
export const app: AppConfig = {
  id: 'maid-bicycle',
  brand: { name: 'Maid Bicycle', detail: 'Cycling infrastructure', logo, favicon },
  version,
  osm: {
    servers: ['osm', 'dev'],
    clientId: import.meta.env.VITE_OSM_CLIENT_ID || undefined,
    devClientId: import.meta.env.VITE_OSM_DEV_CLIENT_ID || undefined,
    loginOrigin: 'http://127.0.0.1:5176',
    envFile: 'apps/maid-bicycle/.env.local',
  },
  editor: editorConfig,
  // the bicycle lines say how they may be ridden, two-way ones too, without a click (ADR 0017)
  lineFocus: true,
}
