// What the type picker lists before the person types: the recently used presets that fit the feature, then the
// defaults for its geometry (defaults.ts). Port of iD's presetIndex.recent and defaults (modules/presets/index.js).
// The list of ids is kept by the editor (packages/ui, recents); this file only reads it.
// On a vertex it also lists the presets that the parent ways expect there (the schema's `expectedVertices`,
// expectedOf), and a search lifts them to the top (boostExpected). iD has neither; Mapache does (issue 14).
import { offered } from './defaults.ts'
import type { Geometry, LonLat, Preset, PresetRow, Presets } from './types.ts'

/** iD's MAX_RECENTS_TO_SHOW: how many recent presets the list shows */
export const RECENTS_TO_SHOW = 8

/** What the picker needs for an empty search, for one feature (its geometries and its place) */
export type Browse = {
  /** The defaults for the geometries: presets and categories, in iD's order */
  defaults: PresetRow[]
  /**
   * The recent presets that fit the geometries and the place, most recent first, at most `RECENTS_TO_SHOW`.
   * An id that is no preset, a hidden preset, a preset that does not match every geometry, and one whose
   * location set does not hold at `loc` are left out, and the list goes on with the next one (iD fills all slots,
   * issue #11405). An id given twice is listed once.
   */
  recent: (ids: readonly string[]) => Preset[]
  /**
   * On a vertex: the presets its parent ways expect there (expectedOf), best first. Empty for other geometries and
   * without parents.
   */
  expected: Preset[]
}

/** How many expected presets the empty picker lists at most: a short list, the search finds the rest */
export const EXPECTED_TO_SHOW = 8

/**
 * The presets that the parent ways of a vertex expect on it (each parent's `expectedVertices`), in the order
 * SCHEMA.md suggests: grouped by how many parents list them, most first; within a group by the best place in a
 * parent's list, then by the order of the parents. Only presets that are searchable, offered for `vertex` and, with
 * `loc`, valid there. A parent listed twice (a way that passes the node twice) counts once.
 */
export function expectedOf(presets: Presets, parents: readonly Preset[], loc?: LonLat): Preset[] {
  const seenParents = new Set<string>()
  const score = new Map<string, { count: number; place: number; parent: number }>()
  parents.forEach((parent, parentIndex) => {
    if (seenParents.has(parent.id)) return
    seenParents.add(parent.id)
    parent.expectedVertices?.forEach((id, place) => {
      const known = score.get(id)
      if (!known) score.set(id, { count: 1, place, parent: parentIndex })
      else {
        known.count++
        if (place < known.place) known.place = place
      }
    })
  })
  const found: Preset[] = []
  for (const id of score.keys()) {
    const preset = presets.preset(id)
    if (!preset || !offered(preset, ['vertex'])) continue
    if (loc !== undefined && !presets.matchesLocation(preset.locationSet, loc)) continue
    found.push(preset)
  }
  const key = (preset: Preset) => score.get(preset.id) ?? { count: 0, place: 0, parent: 0 }
  return found.sort((a, b) => {
    const ka = key(a)
    const kb = key(b)
    return kb.count - ka.count || ka.place - kb.place || ka.parent - kb.parent
  })
}

/**
 * A search's results with the expected presets first, in the search's order, then the others; each once. A last
 * preset without tags (the vertex fallback, which the search puts last) stays last. The list is cut to `limit`.
 */
export function boostExpected(
  found: readonly Preset[],
  expected: readonly Preset[],
  limit = found.length,
): Preset[] {
  if (expected.length === 0) return found.slice(0, limit)
  const ids = new Set(expected.map((preset) => preset.id))
  const last = found.at(-1)
  const fallback = last && Object.keys(last.tags).length === 0 ? last : undefined
  const body = fallback ? found.slice(0, -1) : found
  const lifted = [...body.filter((p) => ids.has(p.id)), ...body.filter((p) => !ids.has(p.id))]
  const cut = lifted.slice(0, fallback ? limit - 1 : limit)
  return fallback ? [...cut, fallback] : cut
}

/**
 * The browse list of a presets instance for a feature with these geometries and this place. Without `loc`
 * every location set holds, as in the search. `parents`: the presets of the ways a vertex is on.
 */
export function browseOf(
  presets: Presets,
  geometries: readonly Geometry[],
  loc?: LonLat,
  parents: readonly Preset[] = [],
): Browse {
  const isVertex = geometries.length === 1 && geometries[0] === 'vertex'
  return {
    defaults: presets.defaults(geometries),
    expected: isVertex ? expectedOf(presets, parents, loc).slice(0, EXPECTED_TO_SHOW) : [],
    recent: (ids) => {
      if (geometries.length === 0) return []
      const seen = new Set<string>()
      const found: Preset[] = []
      for (const id of ids) {
        if (seen.has(id)) continue
        seen.add(id)
        const preset = presets.preset(id)
        if (!preset || !offered(preset, geometries)) continue
        if (loc !== undefined && !presets.matchesLocation(preset.locationSet, loc)) continue
        found.push(preset)
        if (found.length === RECENTS_TO_SHOW) break
      }
      return found
    },
  }
}
