/**
 * The layers of the zone lines, as data (ZonesOnMap turns each into a MapLibre layer). Pure: the tests read them.
 * A line in the colour of its role (roles.ts) over a thin white casing, so it reads on iD's road colours and on aerial
 * imagery; dashed (on the casing) for what the tags only suggest or say against the zone.
 */
import { ROLES } from './network.ts'
import { ROLE_LOOK } from './roles.ts'

export const ZONE_SOURCE = 'traffic-sign-zones'
/** OSM zoom 15 as MapLibre counts it: the zones are about whole quarters, so they show before the editor's zoom 16 */
export const ZONE_MIN_ZOOM = 14

/** A JSON expression of the style spec. The types live in maplibre-gl, which this package does not depend on. */
export type Expression = readonly unknown[]

export type ZoneLayer = {
  id: string
  type: 'line'
  source: string
  minzoom: number
  filter: Expression
  paint: Record<string, unknown>
  layout?: Record<string, unknown>
}

const WIDTH: Expression = ['interpolate', ['linear'], ['zoom'], 14, 2, 17, 4, 19, 6, 22, 9]
const CASING: Expression = ['interpolate', ['linear'], ['zoom'], 14, 4, 17, 7, 19, 9, 22, 12]

/** The colour of a feature's role */
export const ROLE_COLOUR: Expression = [
  'match',
  ['get', 'role'],
  ...ROLES.flatMap((role) => [role, ROLE_LOOK[role].colour]),
  '#000000',
]

const DASHED_ROLES = ROLES.filter((role) => ROLE_LOOK[role].dashed)
const isDashed: Expression = ['in', ['get', 'role'], ['literal', DASHED_ROLES]]

export const ZONE_LAYERS: ZoneLayer[] = [
  {
    id: 'zones-casing',
    type: 'line',
    source: ZONE_SOURCE,
    minzoom: ZONE_MIN_ZOOM,
    // under the dashed lines too: a dash on white reads on aerial imagery, a dash alone does not
    filter: ['all'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ffffff',
      'line-width': CASING,
      'line-opacity': ['case', isDashed, 0.75, 0.9],
    },
  },
  {
    id: 'zones-line',
    type: 'line',
    source: ZONE_SOURCE,
    minzoom: ZONE_MIN_ZOOM,
    filter: ['!', isDashed],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ROLE_COLOUR, 'line-width': WIDTH },
  },
  {
    id: 'zones-line-dashed',
    type: 'line',
    source: ZONE_SOURCE,
    minzoom: ZONE_MIN_ZOOM,
    filter: isDashed,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ROLE_COLOUR, 'line-width': WIDTH, 'line-dasharray': [1.5, 1] },
  },
]
