/**
 * Street space mapped as areas (`area:highway=*`): Maid's own look, because iD has none. iD gives `area:highway` no
 * class (it is not one of its primary keys), so such an area gets the plain white fill of an untagged area and is lost
 * on aerial imagery. Maid draws it like a building, but in plain grey: a thin outline and a light fill, the same for
 * every kind of street space. No colours and no patterns: the lines of the roads and paths lie on top, and anything
 * more makes the map restless (Tobias, 2026-12-02).
 *
 * The bicycle style (module-bike-infrastructure) uses a grey of its own.
 */
import type { Tags } from './classes'

/** Whether a way is street space mapped as an area */
export function isStreetArea(tags: Tags): boolean {
  const value = tags['area:highway']
  return Boolean(value) && value !== 'no'
}

/** Outline of a street area in Maid's standard style: a neutral grey */
export const STREET_AREA_COLOUR = 'rgb(150, 150, 150)'

/** Fill of a street area: the outline grey, light */
const STREET_AREA_FILL = 'rgba(150, 150, 150, 0.2)'

/** Maid's look of a street area: the outline and the fill, or undefined for a way that is not one */
export function streetAreaLook(tags: Tags): { stroke: string; fill: string } | undefined {
  if (!isStreetArea(tags)) return undefined
  return { stroke: STREET_AREA_COLOUR, fill: STREET_AREA_FILL }
}
