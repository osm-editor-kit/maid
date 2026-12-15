/**
 * The presets of Maid Zones: the tagging schema's, with what modules add to them. Only `maid.config.ts` imports this
 * file, and through `import()`: the schema's data and the country data are a chunk of their own, fetched in parallel
 * with the entry and run after the map exists.
 * - street-level images: one field for a feature's image tags (mapillary, panoramax)
 * - traffic signs: one field for `traffic_sign` on roads and paths, with the German signs (a zone sign 274.1 says where
 *   a zone starts)
 * - speed limit: iD's `maxspeed` field edits all maxspeed keys, the kind of limit (`maxspeed:type`) with them
 */
import { maxspeedPresetChanges } from '@osm-editor-kit/maid-module-maxspeed'
import { streetImageryPresetChanges } from '@osm-editor-kit/maid-module-street-imagery'
import { trafficSignPresetChanges } from '@osm-editor-kit/maid-module-traffic-signs'
import { createPresets, withChanges } from '@osm-editor-kit/maid-presets'
import { defaultPresetData } from '@osm-editor-kit/maid-presets/default'

export function makePresets(localized?: unknown) {
  const withSigns = withChanges(
    withChanges({ ...defaultPresetData, localized }, streetImageryPresetChanges),
    trafficSignPresetChanges,
  )
  return createPresets(withChanges(withSigns, maxspeedPresetChanges))
}
