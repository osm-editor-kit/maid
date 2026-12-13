/**
 * Viewfields ("Sichtkegel"): the wedge iD draws on a point or vertex that has a direction (a camera, a sign, a bench,
 * traffic signals). One wedge per direction, its narrow end just above the node, pointing that way.
 *
 * The builder puts the directions into the node's feature as `d0`, `d1` (see `addViewfields`). layers.ts draws one
 * symbol layer per slot on the vertex and point sources, rotating the cone image by that property. So a cone is part
 * of its node's feature. It follows the node through the edit tier, the selection copies and the filters, and a tag
 * change rebuilds it with the node. Nodes without a direction get no property and no work beyond `hasDirectionTags`.
 */
import type { Graph, OsmNode } from '@osm-editor-kit/maid-model'
import type { Tags } from '@osm-editor-kit/maid-style'
import type { Feature, Point } from 'geojson'
import type { LonLat } from './field-overlay'

/**
 * MapLibre zoom from which cones are drawn. iD draws viewfields from OSM zoom 18 (iD's `zoom >= 18` in
 * svg/vertices.js and svg/points.js), and MapLibre's zoom is OSM zoom minus one (layers.ts).
 */
export const CONE_ZOOM = 17

/**
 * The number of directions per node that get a cone. One layer per slot (layers.ts), so the cost is layers, not
 * features. The fixtures have at most two per node, except one node with three in `medium`, which gets two cones.
 * ConeProps must list the same slots.
 */
export const CONE_SLOTS = 2

/**
 * The cone images (direction-images.ts draws them). The narrow end of the wedge starts at a gap from the node, so it
 * comes out from under what the node is drawn as: `viewfield` 3 px from the node, for a plain circle (iD's), and
 * `viewfield-wide` CONE_GAP_WIDE px, for a vertex disc with an icon (8 px and its outline) and for a pin's head.
 */
export const CONE_IMAGE = 'viewfield'
export const CONE_IMAGE_WIDE = 'viewfield-wide'
/** The gap of each cone image in px, from the node (or the pin's head) to the narrow end of the wedge */
export const CONE_GAP = 3
export const CONE_GAP_WIDE = 9.5

/**
 * The centre of a pin's head above its node, in screen px: the pin image (shell images.ts makePin, 19 x 26 px) sits
 * on the node with its bottom edge, and its head is a circle of radius 9 around (9.5, 9.5). A cone on a pin starts
 * there, so it comes out of the head and is not hidden under the pin.
 */
export const PIN_HEAD_ABOVE = 16.5

/** The direction properties of a point or vertex feature: the bearings of its cones, clockwise from north */
export type ConeProps = { d0?: number; d1?: number }

/**
 * The cheap test for every tagged node, before `directions()` runs. It checks the tags that `directions()` reads:
 * `direction`, `stop` (an all-way stop on an intersection) and any `*:direction`. Keys are matched without a regex.
 * OSM's direction keys are lower case, so an upper-case `:Direction` key is not seen here. iD's regex is
 * case-insensitive.
 */
export function hasDirectionTags(tags: Tags): boolean {
  if (tags.direction !== undefined || tags.stop !== undefined) return true
  for (const key in tags) if (key.endsWith(':direction')) return true
  return false
}

/**
 * Puts the first CONE_SLOTS bearings of a node into its feature's properties. Nothing is set for a node with no
 * usable direction. `directions()` (model OsmNode) gives true bearings: the model works in Mercator world
 * coordinates, which are conformal, and handles numbers, cardinals, `;` lists, `forward`/`backward` on a way's vertex
 * and `*:direction` keys, as iD and Rapid do.
 */
export function addViewfields(props: ConeProps, node: OsmNode, graph: Graph): void {
  const angles = node.directions(graph)
  if (angles.length > 0) props.d0 = angles[0]
  if (angles.length > 1) props.d1 = angles[1]
}

/**
 * The preview cones of a field's button (field-overlay.ts `cones`): the same wedge as the real cones, drawn in the
 * helpers' white on navy (direction-images.ts), on the highlight source. `-wide` has the larger gap, for a disc with an
 * icon and a pin's head.
 */
export const CONE_PREVIEW_IMAGE = 'viewfield-preview'
export const CONE_PREVIEW_IMAGE_WIDE = 'viewfield-preview-wide'
/** The `state` of a preview cone feature in the highlight source */
export const CONE_PREVIEW_STATE = 'field-cone'

/**
 * The bearings `node` would have with `key` set to `value` (an empty value takes the key away), as `directions()` gives
 * them: numbers, cardinals, `forward` and `backward` along the node's way. The node itself is not changed.
 */
export function previewBearings(node: OsmNode, graph: Graph, key: string, value: string): number[] {
  const tags: Tags = { ...node.tags }
  if (value === '') delete tags[key]
  else tags[key] = value
  return node.update({ tags }).directions(graph)
}

/**
 * The feature that draws preview cones: a point with the first CONE_SLOTS bearings as `d0`, `d1` (as the real cones
 * have them), `kind` saying whether its node is a vertex or a standalone point (a point can be a pin, and its cone then
 * comes out of the pin's head). No bearing gives no feature.
 */
export function conePreviewFeatures(
  bearings: readonly number[],
  at: LonLat,
  kind: 'vertex' | 'point',
): Feature[] {
  if (bearings.length === 0) return []
  const properties: Record<string, string | number> = {
    id: 'field-cone',
    state: CONE_PREVIEW_STATE,
    kind,
  }
  const props: ConeProps = {}
  if (bearings[0] !== undefined) props.d0 = bearings[0]
  if (bearings[1] !== undefined) props.d1 = bearings[1]
  Object.assign(properties, props)
  return [
    {
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: at } satisfies Point,
    },
  ]
}
