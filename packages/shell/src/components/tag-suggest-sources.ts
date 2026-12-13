import {
  createTaginfo,
  createTaginfoStore,
  moduleStorage,
  type Editor,
  type TaginfoGeometry,
} from '@osm-editor-kit/maid-core'
import type { TagSuggestSource } from '@osm-editor-kit/maid-ui'

const sources = new WeakMap<Editor, Record<TaginfoGeometry, TagSuggestSource>>()

/**
 * The taginfo suggestions of the Tags sheet, one source per geometry, as iD's taginfo.js: one client on the editor's
 * fetch and query cache. One set per editor, so the Tags sheet and the dock's views (the way table's cells) share the
 * client and get the same objects on every render.
 */
export function tagSuggestSourcesOf(editor: Editor): Record<TaginfoGeometry, TagSuggestSource> {
  const known = sources.get(editor)
  if (known) return known
  // taginfo's answers are kept a week in the browser (none under automation, moduleStorage)
  const taginfo = createTaginfo({
    fetch: editor.fetch,
    queries: editor.queries,
    store: createTaginfoStore(moduleStorage()),
  })
  const sourceOf = (kind: TaginfoGeometry): TagSuggestSource => ({
    keys: (query, signal) => taginfo.keys(query, kind, signal),
    values: (key, query, signal) => taginfo.values(key, query, kind, signal),
    // the presets' values come first, at once: read when asked, as the presets may load after the editor
    options: (key) => editor.presets?.valueOptions(key) ?? [],
    fieldKeys: () => editor.presets?.fieldKeys() ?? [],
  })
  const result = {
    point: sourceOf('point'),
    vertex: sourceOf('vertex'),
    line: sourceOf('line'),
    area: sourceOf('area'),
    relation: sourceOf('relation'),
  }
  sources.set(editor, result)
  return result
}
