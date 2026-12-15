/**
 * Opening a task file: parse, find the progress this browser kept, fill the store, remember the file for the next
 * visit. No network here: the text comes from a file picker, the cache or `editor.fetch` (url.ts).
 */
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { orderHash, parseTaskFileText } from '@osm-editor-kit/maid-tasks'
import {
  type FileCache,
  LAST_LIST_KEY,
  mergeLegacy,
  mirrorKey,
  progressKey,
  readStatuses,
} from './local.ts'
import { listKeyOf } from './progress-codec.ts'
import type { TasksStore } from './store.ts'

export type OpenDeps = {
  store: TasksStore
  storage: ModuleStorage
  cache: FileCache
  now?: () => number
  /** Told when a new version of a list kept statuses of the version before (matched by task id) */
  onCarried?: (carried: { count: number; title: string }) => void
}

/**
 * Opens the text of a task file. A file with errors fills `error` (the first errors, at most 100 with a count of the
 * rest) and leaves the open list alone. Returns whether the list is open.
 */
export async function openTaskText(
  deps: OpenDeps,
  text: string,
  fileName: string,
  /** `request`: the number `start` gave; when a newer file started meanwhile, this one is not opened */
  options: { sourceUrl?: string; remember?: boolean; request?: number } = {},
): Promise<boolean> {
  const { store, storage, cache } = deps
  const stale = () => options.request !== undefined && store.getState().request !== options.request
  if (stale()) return false
  const result = parseTaskFileText(text)
  if (!result.ok) {
    store.getState().actions.fail({ fileName, errors: result.errors, omitted: result.omitted })
    return false
  }
  const { file } = result
  const hash = orderHash(file)
  const listKey = listKeyOf(file.maid_tasks.list_id)
  const now = (deps.now ?? Date.now)()
  // the version of this list this browser had before, read before its file is replaced below
  const cached = await cache.load(listKey)
  const before = cached ? parseTaskFileText(cached.text) : undefined
  const beforeFile = before?.ok && orderHash(before.file) !== hash ? before.file : undefined
  // progress that earlier versions of Maid kept by place: of this file, and of the version before
  await mergeLegacy(storage, listKey, file, now)
  if (beforeFile) await mergeLegacy(storage, listKey, beforeFile, now)
  if (stale()) return false
  // by task id: a new version of the list keeps what was done, ignored or skipped, new tasks start open
  const saved = readStatuses(storage, listKey, file)
  store.getState().actions.open({ file, fileName, sourceUrl: options.sourceUrl }, saved)
  const carried = beforeFile ? saved.statuses.filter((status) => status !== 'open').length : 0
  if (carried > 0) deps.onCarried?.({ count: carried, title: file.maid_tasks.title })
  if (options.remember !== false) {
    storage.setItem(LAST_LIST_KEY, listKey)
    await cache.save({
      listKey,
      title: file.maid_tasks.title,
      fileName,
      text,
      savedAt: now,
    })
  }
  return true
}

/** Opens a list this browser kept (the menu's earlier lists). Returns whether it was found. */
export async function openCachedList(deps: OpenDeps, listKey: string): Promise<boolean> {
  const cached = await deps.cache.load(listKey)
  if (!cached) return false
  const request = deps.store.getState().actions.start(cached.fileName)
  return openTaskText(deps, cached.text, cached.fileName, { request })
}

/**
 * Forgets a list in this browser: its file and its progress. Not for the open list: the menu does not offer it.
 */
export async function forgetList(deps: Pick<OpenDeps, 'storage' | 'cache'>, listKey: string) {
  await deps.cache.remove(listKey)
  deps.storage.removeItem(progressKey(listKey))
  deps.storage.removeItem(mirrorKey(listKey))
  if (deps.storage.getItem(LAST_LIST_KEY) === listKey) deps.storage.removeItem(LAST_LIST_KEY)
}

/** Opens the list of the last visit from the cache. Returns whether one was found. */
export async function restoreLastList(deps: OpenDeps): Promise<boolean> {
  const key = deps.storage.getItem(LAST_LIST_KEY)
  if (key === null) return false
  const cached = await deps.cache.load(key)
  if (!cached) return false
  return openTaskText(deps, cached.text, cached.fileName, {
    remember: false,
    request: deps.store.getState().request,
  })
}
