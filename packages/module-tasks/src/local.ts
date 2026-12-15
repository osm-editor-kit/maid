/**
 * What this browser keeps of a list: the status of each task by its `task_id` (`maid:task-progress:<listKey>`), and
 * the file itself in IndexedDB so a reload finds the list again. Under automation (`isAutomated`) neither is read or
 * written: `moduleStorage()` is empty then, and the cache is off.
 *
 * The statuses are keyed by list and task id only: not by the place in the file, not by the file's order hash, not by
 * entity ids or versions. A new version of the list, a file with another order, a save that gives new features their
 * ids: none of them touches what was kept. Only a change of one task's status writes, and it writes only that task
 * (`writeStatusChanges`), so no reset of the store can overwrite the kept statuses with "all open".
 *
 * Versions before 2026-12 kept the statuses by place (`maid:tasks:<listKey>`, the order hash and two bits per task).
 * Those entries are read once per file they belong to (`mergeLegacy`), never written and never deleted: an older tab
 * of Maid still reads and writes them.
 */
import { isAutomated, type ModuleStorage } from '@osm-editor-kit/maid-core'
import { orderHash, type TaskFile } from '@osm-editor-kit/maid-tasks'
import Dexie, { type Table } from 'dexie'
import { decodeStatuses, encodeStatuses, type TaskStatus } from './progress-codec.ts'
import type { SavedProgress, TasksStore } from './store.ts'

/** The storage key of a list's statuses by task id */
export function progressKey(listKey: string): string {
  return `maid:task-progress:${listKey}`
}

/** Where a kept entry that did not parse is moved before a new one is written: it is never dropped */
export function brokenProgressKey(listKey: string): string {
  return `maid:task-progress-broken:${listKey}`
}

/** The storage key of a list's progress in versions before 2026-12 (by place in the file) */
export function mirrorKey(listKey: string): string {
  return `maid:tasks:${listKey}`
}

/** The storage key that names the list to open again after a reload */
export const LAST_LIST_KEY = 'maid:tasks-last'

/** How long after taking over old statuses the module looks for tasks whose change is already in the data */
export const RECOVER_DAYS = 30

const CODES = { done: 'd', ignored: 'i', skipped: 's' } as const satisfies Record<
  Exclude<TaskStatus, 'open'>,
  string
>
const STATUS_OF_CODE: Record<string, TaskStatus> = { d: 'done', i: 'ignored', s: 'skipped' }

/**
 * What is stored: `t` the status code of each task that is not open, by task id; `u` the time of the last write;
 * `l` the order hashes whose old entry was taken over already; `r` until when tasks whose change is in the data may
 * be set to done (`recover.ts`), set when old statuses were taken over.
 */
type ProgressText = { v: 2; t: Record<string, string>; u: number; l?: string[]; r?: number }

/** The statuses kept for a list */
export type KeptProgress = {
  /** Every task that is not open, by task id */
  byId: ReadonlyMap<string, TaskStatus>
  /** The order hashes of old entries already taken over */
  legacy: readonly string[]
  /** Until when (ms) tasks whose change is already in the data are set to done */
  recoverUntil?: number
}

const EMPTY: KeptProgress = { byId: new Map(), legacy: [] }

function parseProgress(raw: string): KeptProgress | undefined {
  try {
    const text = JSON.parse(raw) as Partial<ProgressText>
    if (text.v !== 2 || typeof text.t !== 'object' || text.t === null) return undefined
    const byId = new Map<string, TaskStatus>()
    for (const [id, code] of Object.entries(text.t)) {
      const status = STATUS_OF_CODE[String(code)]
      if (status) byId.set(id, status)
    }
    const legacy = Array.isArray(text.l) ? text.l.filter((h) => typeof h === 'string') : []
    return { byId, legacy, ...(typeof text.r === 'number' ? { recoverUntil: text.r } : {}) }
  } catch {
    return undefined
  }
}

/** The statuses kept for a list; none kept (or unreadable) reads as every task open */
export function readProgress(storage: ModuleStorage, listKey: string): KeptProgress {
  const raw = storage.getItem(progressKey(listKey))
  if (raw === null) return EMPTY
  return parseProgress(raw) ?? EMPTY
}

function writeProgress(
  storage: ModuleStorage,
  listKey: string,
  progress: KeptProgress,
  now: number,
): void {
  const key = progressKey(listKey)
  const raw = storage.getItem(key)
  // an entry that does not parse is kept aside, not overwritten: it may still be read by a person
  if (raw !== null && parseProgress(raw) === undefined)
    storage.setItem(brokenProgressKey(listKey), raw)
  const t: Record<string, string> = {}
  for (const [id, status] of progress.byId) if (status !== 'open') t[id] = CODES[status]
  const text: ProgressText = {
    v: 2,
    t,
    u: now,
    ...(progress.legacy.length > 0 ? { l: [...progress.legacy] } : {}),
    ...(progress.recoverUntil !== undefined ? { r: progress.recoverUntil } : {}),
  }
  storage.setItem(key, JSON.stringify(text))
}

/**
 * Writes the statuses that changed, by task id, into what is kept for the list. Every other task keeps what was
 * stored, also tasks that are not in the file open now (another version of the list). Read and written in one go,
 * synchronously: a newer change cannot land before an older one.
 */
export function writeStatusChanges(
  storage: ModuleStorage,
  listKey: string,
  changes: ReadonlyMap<string, TaskStatus>,
  now = Date.now(),
): void {
  if (changes.size === 0) return
  const kept = readProgress(storage, listKey)
  const byId = new Map(kept.byId)
  for (const [id, status] of changes) {
    if (status === 'open') byId.delete(id)
    else byId.set(id, status)
  }
  writeProgress(storage, listKey, { ...kept, byId }, now)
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
 * Keeps the statuses of the store's open list in the storage: each change is written by task id, only the tasks that
 * changed. Opening or closing a list writes nothing, so a store that starts with every task open cannot overwrite what
 * was kept. Returns the unsubscribe.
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

/** The status of each task of the file, in file order, from what is kept */
export function statusesOf(file: TaskFile, kept: KeptProgress): TaskStatus[] {
  return file.features.map((task) => kept.byId.get(task.properties.task_id) ?? 'open')
}

/** The statuses kept for the file's tasks, in file order */
export function readStatuses(
  storage: ModuleStorage,
  listKey: string,
  file: TaskFile,
): SavedProgress {
  return { statuses: statusesOf(file, readProgress(storage, listKey)) }
}

/**
 * Takes over the progress an earlier version of Maid kept for this file (`maid:tasks:<listKey>`, by place) into the
 * statuses by task id, once per order hash: a task that has a status by id already keeps it. Returns how many
 * statuses were taken over. Idempotent: a second call for the same file changes nothing, so a task the person set
 * back to open afterwards stays open. The old entry is left as it is.
 */
export async function mergeLegacy(
  storage: ModuleStorage,
  listKey: string,
  file: TaskFile,
  now = Date.now(),
): Promise<number> {
  const raw = storage.getItem(mirrorKey(listKey))
  if (raw === null) return 0
  const hash = orderHash(file)
  if (readProgress(storage, listKey).legacy.includes(hash)) return 0
  const old = await readLegacyMirror(storage, listKey, hash, file.features.length)
  if (!old) return 0
  // read again after the await: a status written meanwhile wins
  const kept = readProgress(storage, listKey)
  if (kept.legacy.includes(hash)) return 0
  const byId = new Map(kept.byId)
  let count = 0
  file.features.forEach((task, index) => {
    const status = old.statuses[index]
    const id = task.properties.task_id
    if (!status || status === 'open' || byId.has(id)) return
    byId.set(id, status)
    count++
  })
  writeProgress(
    storage,
    listKey,
    {
      byId,
      legacy: [...kept.legacy, hash],
      // statuses of the lists saved before this version may have been reset by an upload: look for tasks whose
      // change is in the data for a while (recover.ts), once, from the first take-over
      recoverUntil: kept.recoverUntil ?? now + RECOVER_DAYS * 24 * 60 * 60 * 1000,
    },
    now,
  )
  return count
}

/**
 * What versions before 2026-12 stored: `s` the encoded statuses, `h` the order hash of the file they belong to.
 * Entries of even earlier versions also hold `l`, `a` and `g` (the removed sync with the OSM account): ignored.
 */
type MirrorText = { v: 1; s: string; h: string }

/**
 * Writes progress in the format before 2026-12. Only the tests use it, to make the entries of earlier versions.
 */
export async function writeLegacyMirror(
  storage: ModuleStorage,
  listKey: string,
  hash: string,
  progress: SavedProgress,
): Promise<void> {
  const text: MirrorText = { v: 1, s: await encodeStatuses(progress.statuses), h: hash }
  storage.setItem(mirrorKey(listKey), JSON.stringify(text))
}

/**
 * Reads the progress of a list in the format before 2026-12. Undefined when there is none, when it is for another
 * order of tasks (`orderHash` differs) or when it does not decode. `count` is the number of tasks of the file.
 */
export async function readLegacyMirror(
  storage: ModuleStorage,
  listKey: string,
  hash: string,
  count: number,
): Promise<SavedProgress | undefined> {
  const raw = storage.getItem(mirrorKey(listKey))
  if (raw === null) return undefined
  try {
    const text = JSON.parse(raw) as Partial<MirrorText>
    if (text.v !== 1 || text.h !== hash || typeof text.s !== 'string') return undefined
    const statuses: TaskStatus[] = await decodeStatuses(text.s, count)
    return { statuses }
  } catch {
    return undefined
  }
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
