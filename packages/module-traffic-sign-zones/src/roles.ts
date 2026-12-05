/**
 * The look of each role: the colours of the traffic sign zone map on osm-verkehrswende.org (tilda-geo PR 442,
 * `subcat_trafficSignPositions.const.ts`; areas.ts), so both maps read the same. That map has no colour for "outside":
 * the slate is Maid's. Dashed: what the tags only suggest (an assumed zone, a candidate) or say against the
 * zone (outside), as the dashed outlines of the assumed zones and candidates there.
 */
import { AREA_COLOURS } from './areas.ts'
import type { ZoneRole } from './network.ts'

export type RoleLook = { colour: string; dashed?: boolean }

export const ROLE_LOOK: Record<ZoneRole, RoleLook> = {
  speed: { colour: '#60A5FA' },
  bicycle: { colour: AREA_COLOURS.bicycle },
  living: { colour: AREA_COLOURS.living },
  pedestrian: { colour: '#8B5CF6' },
  parking: { colour: '#6B7280' },
  gap: { colour: '#F97316' },
  candidate: { colour: '#1D4ED8', dashed: true },
  assumed: { colour: '#60A5FA', dashed: true },
  outside: { colour: '#475569', dashed: true },
}
