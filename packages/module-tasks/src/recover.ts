/**
 * Getting back statuses that were lost: an upload in versions before 2026-12 set every task that Apply had made done
 * back to its status before (TasksController followed the emptied history). The edits themselves were uploaded, so
 * the data now shows them: an open task whose tag option is already in the tags of its features was done.
 *
 * Only for lists whose progress was taken over from those versions, and only for a while (`recoverUntil` in local.ts,
 * 30 days), so that lists made later never change their statuses by themselves. Only open tasks, only options that
 * change tags (no operations: their shape cannot be read from the tags), only with every feature of the option loaded.
 */
import { isApplied, type TaskFile } from '@osm-editor-kit/maid-tasks'
import { entityIdOfRef } from './list.ts'
import type { TaskStatus } from './progress-codec.ts'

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
