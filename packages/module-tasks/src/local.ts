/**
 * What this browser keeps of a list: the status of each task by its `task_id` (`maid:task-progress:<listKey>`), and
 * the file itself in IndexedDB so a reload finds the list again. Under automation (`isAutomated`) neither is read or
 * written: `moduleStorage()` is empty then, and the cache is off.
 *
 * The key is the list and the task id, nothing that changes with a save (entity ids, versions) or with a new file
 * (order, count). Only a status change writes, and only for the tasks that changed, so no reset of the store can
 * overwrite what is kept with "all open" (ADR 0021).
 */
import { isAutomated, type ModuleStorage } from '@osm-editor-kit/maid-core'
import type { TaskFile } from '@osm-editor-kit/maid-tasks'
import Dexie, { type Table } from 'dexie'
import type { TaskStatus } from './status.ts'
import type { SavedProgress, TasksStore } from './store.ts'
import type { Pos } from './walk.ts'

/** The storage key of a list's statuses */
export function progressKey(listKey: string): string {
  return `maid:task-progress:${listKey}`
}

/** The storage key of the point a list's order starts at */
export function orderStartKey(listKey: string): string {
  return `maid:task-order:${listKey}`
}

/** The kept start of a list's order; undefined when none is kept or it is unreadable */
export function readOrderStart(storage: ModuleStorage, listKey: string): Pos | undefined {
  try {
    const value: unknown = JSON.parse(storage.getItem(orderStartKey(listKey)) ?? 'null')
    if (!Array.isArray(value)) return undefined
    const [lon, lat] = value as unknown[]
    return Number.isFinite(lon) && Number.isFinite(lat) ? [lon as number, lat as number] : undefined
  } catch {
    return undefined
  }
}

export function writeOrderStart(storage: ModuleStorage, listKey: string, start: Pos): void {
  storage.setItem(orderStartKey(listKey), JSON.stringify(start))
}

/** The storage key that names the list to open again after a reload */
export const LAST_LIST_KEY = 'maid:tasks-last'

const CODES = { done: 'd', ignored: 'i', skipped: 's' } as const satisfies Record<
  Exclude<TaskStatus, 'open'>,
  string
>
const STATUS_OF_CODE: Record<string, TaskStatus> = { d: 'done', i: 'ignored', s: 'skipped' }

/** What is stored: the code of each task that is not open, by task id */
type ProgressText = { v: 2; t: Record<string, string> }

/** The kept statuses of a list, by task id: every task that is not open. Empty when none are kept or unreadable. */
export function readProgress(storage: ModuleStorage, listKey: string): Map<string, TaskStatus> {
  const byId = new Map<string, TaskStatus>()
  const raw = storage.getItem(progressKey(listKey))
  if (raw === null) return byId
  try {
    const text = JSON.parse(raw) as Partial<ProgressText>
    if (text.v !== 2 || typeof text.t !== 'object' || text.t === null) return byId
    for (const [id, code] of Object.entries(text.t)) {
      const status = STATUS_OF_CODE[String(code)]
      if (status) byId.set(id, status)
    }
  } catch {
    // unreadable: every task open, and the next change writes a readable entry
  }
  return byId
}

/**
 * Writes the statuses that changed, by task id, into what is kept for the list. Every other task keeps its status,
 * also tasks the open file does not have (another version of the list). Read and written in one synchronous step,
 * so a newer change cannot land before an older one.
 */
export function writeStatusChanges(
  storage: ModuleStorage,
  listKey: string,
  changes: ReadonlyMap<string, TaskStatus>,
): void {
  if (changes.size === 0) return
  const byId = readProgress(storage, listKey)
  for (const [id, status] of changes) {
    if (status === 'open') byId.delete(id)
    else byId.set(id, status)
  }
  const t: Record<string, string> = {}
  for (const [id, status] of byId) if (status !== 'open') t[id] = CODES[status]
  const text: ProgressText = { v: 2, t }
  storage.setItem(progressKey(listKey), JSON.stringify(text))
}

/** The tasks whose status differs between two status arrays of the same file, by task id */
export function changedStatuses(
  file: TaskFile,
  before: readonly TaskStatus[],
  after: readonly TaskStatus[],
): Map<string, TaskStatus> {
  const changes = new Map<string, TaskStatus>()
  file.features.forEach((task, index) => {
    const status = after[index]
    if (status !== undefined && status !== before[index])
      changes.set(task.properties.task_id, status)
  })
  return changes
}

/**
 * Keeps the statuses of the store's open list: each change is written for the tasks that changed. Opening or
 * closing a list writes nothing. Returns the unsubscribe.
 */
export function keepStatuses(store: TasksStore, storage: ModuleStorage): () => void {
  return store.subscribe((state, previous) => {
    const { list } = state
    if (!list || state.list !== previous.list || state.statuses === previous.statuses) return
    writeStatusChanges(
      storage,
      list.listKey,
      changedStatuses(list.file, previous.statuses, state.statuses),
    )
  })
}

/** The kept statuses of the file's tasks, in file order */
export function readStatuses(
  storage: ModuleStorage,
  listKey: string,
  file: TaskFile,
): SavedProgress {
  const byId = readProgress(storage, listKey)
  return { statuses: file.features.map((task) => byId.get(task.properties.task_id) ?? 'open') }
}

/** A file kept for the next visit */
export type CachedFile = {
  listKey: string
  title: string
  fileName: string
  text: string
  savedAt: number
}

/** The files this browser keeps, by list key */
export type FileCache = {
  save: (file: CachedFile) => Promise<void>
  load: (listKey: string) => Promise<CachedFile | undefined>
  remove: (listKey: string) => Promise<void>
  /** Every kept file without its text, the newest first: the lists to open again */
  list: () => Promise<Omit<CachedFile, 'text'>[]>
}

class TasksDB extends Dexie {
  // `declare`: Dexie creates the table property itself
  declare files: Table<CachedFile, string>

  constructor(name: string) {
    // the factory is read when the database is made, not when Dexie loads (tests set it up first)
    super(name, { indexedDB: globalThis.indexedDB, IDBKeyRange: globalThis.IDBKeyRange })
    this.version(1).stores({ files: 'listKey' })
  }
}

const OFF: FileCache = {
  save: async () => {},
  load: async () => undefined,
  remove: async () => {},
  list: async () => [],
}

/**
 * The IndexedDB cache of the loaded files, one row per list. A failure (private window, blocked storage) is a miss,
 * never an error: the list then lives only for this visit. Off under automation unless `enabled` says otherwise.
 */
export function createFileCache(name = 'maid-tasks', enabled = !isAutomated()): FileCache {
  if (!enabled) return OFF
  let db: TasksDB | undefined
  const open = () => (db ??= new TasksDB(name))
  return {
    async save(file) {
      try {
        await open().files.put(file)
      } catch {
        // the list stays for this visit only
      }
    },
    async load(listKey) {
      try {
        return await open().files.get(listKey)
      } catch {
        return undefined
      }
    },
    async remove(listKey) {
      try {
        await open().files.delete(listKey)
      } catch {
        // nothing to remove
      }
    },
    async list() {
      try {
        const files = await open().files.toArray()
        return files
          .map(({ text: _text, ...rest }) => rest)
          .toSorted((a, b) => b.savedAt - a.savedAt)
      } catch {
        return []
      }
    },
  }
}
