/** The statuses of a task, and the key of a list in this browser */

/** The statuses a task can have. Their order is kept: the old progress format used the index as its code. */
export const TASK_STATUSES = ['open', 'done', 'ignored', 'skipped'] as const

/** One status of a task. */
export type TaskStatus = (typeof TASK_STATUSES)[number]

/**
 * The 8-character key of a list, from its id: FNV-1a (32 bits) of the id, in base 36. It names the list's entries in
 * this browser (`maid:task-progress:<listKey>`) and in the file cache.
 */
export function listKeyOf(listId: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < listId.length; index++) {
    hash ^= listId.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  // a 32-bit value needs at most 7 characters of base 36
  return (hash >>> 0).toString(36).padStart(8, '0')
}
