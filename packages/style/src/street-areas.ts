/**
 * Street space mapped as areas (`area:highway=*`): Maid's own look, because iD has none. iD gives `area:highway` no
 * class (it is not one of its primary keys), so such an area gets the plain white fill of an untagged area and is lost
 * on aerial imagery. Maid draws it like a building: a thin outline and a light fill of the same colour, a calm tint per
 * kind of space, so that the lines of the roads and paths on top stay the strongest (Tobias, 2026-12-02).
 *
 * The bicycle style (module-bike-infrastructure) uses the same kinds with its own, greyer colours.
 */
import type { Tags } from './classes'

/** The kinds of street space a colour is chosen for */
export type StreetAreaKind = 'carriageway' | 'cycleway' | 'footway' | 'other'

/**
 * The `area:highway` values of each kind but `other` (everything else: traffic islands, verges, …). Lists, so a lens
 * can match them as data.
 */
export const STREET_AREA_VALUES: Record<Exclude<StreetAreaKind, 'other'>, string[]> = {
  // space where motor vehicles drive or park: the carriageway values of `highway`, bus stops and parking lanes
  carriageway: [
    'motorway',
    'motorway_link',
    'trunk',
    'trunk_link',
    'primary',
    'primary_link',
    'secondary',
    'secondary_link',
    'tertiary',
    'tertiary_link',
    'unclassified',
    'residential',
    'living_street',
    'service',
    'track',
    'road',
    'busway',
    'turning_circle',
    'bus_stop',
    'emergency',
    'parking',
  ],
  cycleway: ['cycleway'],
  footway: ['footway', 'pedestrian', 'path', 'steps', 'corridor', 'platform'],
}

const CARRIAGEWAY: ReadonlySet<string> = new Set(STREET_AREA_VALUES.carriageway)
const CYCLEWAY: ReadonlySet<string> = new Set(STREET_AREA_VALUES.cycleway)
const FOOTWAY: ReadonlySet<string> = new Set(STREET_AREA_VALUES.footway)

/** The kind of street space an `area:highway` value is, or undefined for a way without `area:highway` */
export function streetAreaKind(tags: Tags): StreetAreaKind | undefined {
  const value = tags['area:highway']
  if (!value || value === 'no') return undefined
  if (CARRIAGEWAY.has(value)) return 'carriageway'
  if (CYCLEWAY.has(value)) return 'cycleway'
  if (FOOTWAY.has(value)) return 'footway'
  return 'other'
}

/** Outline colour of each kind in Maid's standard style; the fill is the same colour at FILL_ALPHA */
export const STREET_AREA_COLOURS: Record<StreetAreaKind, string> = {
  // a grey a little darker than iD's parking, so an asphalt road reads as asphalt
  carriageway: 'rgb(150, 150, 160)',
  // iD's cycleway blue, paler
  cycleway: 'rgb(120, 170, 220)',
  // iD's sidewalk pink, a little warmer
  footway: 'rgb(214, 170, 150)',
  // traffic islands, verges and the rest: a light green-grey
  other: 'rgb(160, 185, 150)',
}

/** Alpha of the fill, as iD's building fill */
const FILL_ALPHA = 0.3

/** Maid's look of a street area: the outline and the fill, or undefined for a way that is not one */
export function streetAreaLook(tags: Tags): { stroke: string; fill: string } | undefined {
  const kind = streetAreaKind(tags)
  if (!kind) return undefined
  const stroke = STREET_AREA_COLOURS[kind]
  return { stroke, fill: stroke.replace('rgb(', 'rgba(').replace(')', `, ${FILL_ALPHA})`) }
}
