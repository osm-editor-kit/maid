/**
 * The look of "this field is about the left (right) side of the way": a dashed helper line beside the way with arrows
 * that point away from it (docs/design/map-highlights.md, Field side). One place for the map (layers.ts `field-side-*`,
 * direction-images.ts) and for the small piece of the way in the inspector's title line (ui SidePiece), so both show
 * the same picture. Pure: numbers and SVG path data.
 */
import { outlineGap, RING_EDGE_WIDTH } from './way-hull'

/**
 * Helper lines and marks of commands and tools (previews, guides, measurement, field sides, shape tools, rotate,
 * reroute): white on a casing of HIGHLIGHT_EDGE. Not a colour: the lenses draw their data in blue, red and yellow, and a
 * blue helper was lost among them.
 */
export const HELPER_COLOUR = '#ffffff'
/** The dark edge of the selection's outline, and the casing of helpers: it reads on light ground */
export const HIGHLIGHT_EDGE = '#0b1f33'
/** The casing of a helper line, in px on each side of it */
export const HELPER_CASING_PAD = 1.5
/** A dashed helper line (a proposal, a field's side): its width, its dash and its gap in px */
export const HELPER_DASHED = { width: 3, dash: 8, gap: 5 } as const

/** The image of the side's arrow (direction-images.ts) */
export const FIELD_SIDE_ARROW = 'maid-field-side-arrow'
/**
 * The side's arrow, in px: a short stem and a broad head that points up, its stem's foot at (0, 0) in the middle of the
 * dashed line. A broad head, so it reads as "this side" and not as a riding direction.
 */
export const SIDE_ARROW = {
  path: 'M-2 0 V-6 H-8 L0 -15 L8 -6 H2 V0 Z',
  /** The box of the path with its casing: half its width, and from its tip to its foot */
  halfWidth: 10,
  height: 18,
} as const

/** Free px between the selection's ring and the casing of the side line */
const RING_CLEARANCE = 2

/**
 * From the way's middle to the side line's middle, in px: outside the selection's ring, which lies around the road and
 * the lenses' side lines.
 */
export function fieldSideOffset(casing: number): number {
  const ring = outlineGap(casing) / 2 + RING_EDGE_WIDTH
  return ring + RING_CLEARANCE + HELPER_DASHED.width / 2 + HELPER_CASING_PAD
}
