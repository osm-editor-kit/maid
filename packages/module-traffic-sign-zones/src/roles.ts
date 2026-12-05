/**
 * The look of each role: the colours of the traffic sign zone map on osm-verkehrswende.org (tilda-geo PR 442, its
 * `constants.ts`), so both maps read the same. That map has no colour for the bicycle zone and none for "outside": the
 * green and the slate are Maid's. Dashed: what the tags only suggest (an assumed zone, a candidate) or say against the
 * zone (outside), as the dashed outlines of the assumed zones and candidates there.
 */
import type { ZoneRole } from './network.ts'

export type RoleLook = { colour: string; dashed?: boolean }

export const ROLE_LOOK: Record<ZoneRole, RoleLook> = {
  speed: { colour: '#60A5FA' },
  bicycle: { colour: '#10B981' },
  living: { colour: '#FACC15' },
  pedestrian: { colour: '#8B5CF6' },
  parking: { colour: '#6B7280' },
  gap: { colour: '#F97316' },
  candidate: { colour: '#1D4ED8', dashed: true },
  assumed: { colour: '#60A5FA', dashed: true },
  outside: { colour: '#475569', dashed: true },
}
