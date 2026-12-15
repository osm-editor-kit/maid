/**
 * Part of the migration (index.ts). An upload before 2026-12 reopened the tasks Apply had made done, but the edits
 * were uploaded, so the data shows them: an open task whose tag option is in the tags of its features looks done.
 * Only options that change tags (operations cannot be read from tags), only with every feature of the option loaded.
 * An option that changes nothing on a feature counts as in the data too: that is why the person confirms.
 */
import { isApplied, type TaskFile } from '@osm-editor-kit/maid-tasks'
import { entityIdOfRef } from '../list.ts'
import type { TaskStatus } from '../status.ts'

/** The tags of a loaded feature by editor id (`w123`), undefined when it is not loaded */
export type TagsOf = (entityId: string) => Readonly<Record<string, string>> | undefined

/**
 * The indexes of the open tasks among `candidates` (all tasks when left out) whose change is in the data: one of
 * their `tag` options without operations is applied to every feature it is for (`osm` of the option, or else of the
 * task). A task without features, or with one not loaded, is left open.
 */
export function tasksDoneInData(
  file: TaskFile,
  statuses: readonly TaskStatus[],
  tagsOf: TagsOf,
  candidates?: Iterable<number>,
): number[] {
  const indexes = candidates ?? file.features.keys()
  const found: number[] = []
  for (const index of indexes) {
    const task = file.features[index]
    if (!task || statuses[index] !== 'open') continue
    const done = (task.properties.options ?? []).some((option) => {
      if ((option.action ?? 'tag') !== 'tag' || option.operations !== undefined) return false
      if (Object.keys(option.set ?? {}).length === 0 && (option.remove ?? []).length === 0)
        return false
      const refs = option.osm ?? task.properties.osm ?? []
      if (refs.length === 0) return false
      return refs.every((ref) => {
        const tags = tagsOf(entityIdOfRef(ref))
        return tags !== undefined && isApplied(tags, option)
      })
    })
    if (done) found.push(index)
  }
  return found
}
