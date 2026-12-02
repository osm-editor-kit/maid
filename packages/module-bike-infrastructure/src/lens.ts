/**
 * The map style "Bicycle infrastructure": the bicycle editor's default look with everything but the highways dimmed,
 * and its chosen legend (`bikeLegend`). The lines themselves are drawn by the map content (BikeInfraOnMap), with or
 * without this lens: a lens restyles the features of the OSM data only.
 */
import {
  STREET_AREA_VALUES,
  type Lens,
  type LensLegend,
  type LensLegendEntry,
  type LensRule,
} from '@osm-editor-kit/maid-style'
import { GROUPS, type GroupId } from './groups.ts'
import { m } from './messages.ts'
import { BIKE_LENS_ID } from './shown.ts'

/** The legend text of a group, in the page's language */
export function groupLabel(id: GroupId): string {
  switch (id) {
    case 'separated':
      return m.group_separated()
    case 'lane':
      return m.group_lane()
    case 'sharedMotor':
      return m.group_shared_motor()
    case 'footSegregated':
      return m.group_foot_segregated()
    case 'footShared':
      return m.group_foot_shared()
    case 'footwayBicycle':
      return m.group_footway_bicycle()
    case 'needsClarification':
      return m.group_needs_clarification()
  }
}

/** A dash in line widths, as the map's dashed lines (layers.ts) */
const DASH = [2, 1.5]

/**
 * The chosen legend of the bicycle infrastructure: the groups, then what the shapes mean (a line at the road's edge,
 * the kerb lines of a sidepath, the dotted side, the sign). Shown for the lens only.
 * A getter per text, so it is read in the page's language.
 */
export const bikeLegend: LensLegend = {
  get entries(): LensLegendEntry[] {
    return [
      ...GROUPS.map((group): LensLegendEntry => ({
        label: groupLabel(group.id),
        color: group.colour,
        casing: true,
        ...(group.dashed ? { dash: DASH } : {}),
      })),
      { label: m.legend_on_road(), color: '#0098f0', road: true },
      { label: m.legend_sidepath(), color: '#174ed9', casing: true, kerbs: true },
      { label: m.legend_separate(), color: '#174ed9', width: 1.5, dash: [1, 2], road: true },
      { label: m.legend_sign(), color: '#174ed9', casing: true, sign: true },
      { label: m.legend_street_areas(), color: STREET_AREA_GREY, width: 1.5 },
    ]
  },
  get note() {
    return m.legend_note()
  },
}

/** The outline of a street area (`area:highway`) in this style: a grey that stays under the coloured lines */
const STREET_AREA_GREY = 'rgb(125, 125, 135)'

/**
 * Street space mapped as areas (`area:highway`), drawn like the buildings: a thin outline and a light fill, in greys
 * with a hint of the kind (footways warmer, cycle lanes cooler), so they read as areas on aerial imagery and never
 * compete with the colours of the bicycle lines, which the map content draws above every area (Tobias, 2026-12-02).
 */
const streetAreaRules: LensRule[] = [
  {
    match: { 'area:highway': STREET_AREA_VALUES.carriageway },
    color: STREET_AREA_GREY,
    fillOpacity: 0.25,
  },
  {
    match: { 'area:highway': STREET_AREA_VALUES.cycleway },
    color: 'rgb(130, 145, 170)',
    fillOpacity: 0.25,
  },
  {
    match: { 'area:highway': STREET_AREA_VALUES.footway },
    color: 'rgb(170, 150, 135)',
    fillOpacity: 0.25,
  },
  { match: { 'area:highway': true }, color: 'rgb(140, 160, 135)', fillOpacity: 0.25 },
]

export const bikeInfrastructureLens: Lens = {
  id: BIKE_LENS_ID,
  get name() {
    return m.lens_name()
  },
  get description() {
    return m.lens_description()
  },
  legend: bikeLegend,
  geometry: ['line', 'area'],
  rest: 'dim',
  // roads and paths keep their own look: the lens only dims everything else, the lines are the map content's.
  // Buildings keep theirs too: dimmed to a quarter they vanish on aerial imagery (as in the parking lens). Street
  // areas get a calm grey look of their own (streetAreaRules).
  rules: [
    { match: { building: true }, opacity: 1 },
    { match: { highway: true }, opacity: 1 },
    ...streetAreaRules,
  ],
  halo: sideReach,
}

const SIDE_KEY = /^cycleway(:(left|right|both))?$/
const NO_SIDE = new Set(['no', 'none'])
const BICYCLE_KEY = /^sidewalk(:(left|right|both))?:bicycle$/
const BICYCLE_YES = new Set(['yes', 'designated', 'permissive'])

/**
 * How far the road's side lines reach past its casing, in px (layers.ts sideOffset: a lane 2 px, a sidewalk where
 * bicycles ride 5.5 px): the hover and selection halo reaches that much further, so it still shows around them (Tobias,
 * 2026-11-27). Read from the tags, not from TILDA: it runs for every road the map draws. A side drawn as "separate" is
 * counted as a lane, a little more than its dotted line needs.
 */
export function sideReach(tags: Readonly<Record<string, string | undefined>>): number | undefined {
  let lane = false
  for (const key in tags) {
    const value = tags[key]
    if (value === undefined) continue
    if (BICYCLE_KEY.test(key) && BICYCLE_YES.has(value)) return 5.5
    if (!lane && SIDE_KEY.test(key) && !NO_SIDE.has(value)) lane = true
  }
  return lane ? 2 : undefined
}
