/**
 * The map style "Traffic sign zones": the zone editor's default look with everything but the roads dimmed, and its
 * legend: one row per role (roles.ts). The lines themselves are drawn by the map content (ZonesOnMap): a lens restyles
 * the features of the OSM data only, and a role needs the neighbouring ways (a gap, a candidate).
 */
import type { Lens, LensLegend, LensLegendEntry } from '@osm-editor-kit/maid-style'
import { m } from './messages.ts'
import { ROLES, type ZoneRole } from './network.ts'
import { ROLE_LOOK } from './roles.ts'
import { ZONES_LENS_ID } from './shown.ts'

/** The legend text of a role, in the page's language */
export function roleLabel(role: ZoneRole): string {
  switch (role) {
    case 'speed':
      return m.role_speed()
    case 'bicycle':
      return m.role_bicycle()
    case 'living':
      return m.role_living()
    case 'pedestrian':
      return m.role_pedestrian()
    case 'parking':
      return m.role_parking()
    case 'gap':
      return m.role_gap()
    case 'candidate':
      return m.role_candidate()
    case 'assumed':
      return m.role_assumed()
    case 'outside':
      return m.role_outside()
  }
}

/** The legend: a row per role, dashed where the map dashes it. A getter per text, read in the page's language. */
export const zonesLegend: LensLegend = {
  get entries(): LensLegendEntry[] {
    return ROLES.map((role) => ({
      label: roleLabel(role),
      color: ROLE_LOOK[role].colour,
      casing: true,
      ...(ROLE_LOOK[role].dashed ? { dash: [1.5, 1] } : {}),
    }))
  },
  get note() {
    return m.legend_note()
  },
}

export const zonesLens: Lens = {
  id: ZONES_LENS_ID,
  get name() {
    return m.lens_name()
  },
  get description() {
    return m.lens_description()
  },
  legend: zonesLegend,
  geometry: ['line', 'area'],
  rest: 'dim',
  // roads keep their own look under the zone lines (a main road is the border of a zone), buildings theirs so they
  // stay readable on aerial imagery; the rest is dimmed
  rules: [
    { match: { highway: true }, opacity: 1 },
    { match: { building: true }, opacity: 1 },
  ],
}
