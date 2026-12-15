/**
 * MIGRATION, to be deleted after 2027-01-15 (ADR 0021). It only matters to the few people who used task lists
 * before 2026-12.
 *
 * Until then Maid kept the statuses by place in the file (`maid:tasks:<listKey>`, two bits per task, valid for one
 * order hash), and an upload reopened every task Apply had made done. This folder:
 * - takes those entries over into the statuses by task id, once per file version (`takeOverLegacy`);
 * - for 30 days offers to mark open tasks done whose change is already in the server's data (`recoverLegacy`): what
 *   the upload bug reopened, as far as tags can show it. A toast asks; nothing changes without the click.
 *
 * To delete it: this folder, the calls marked `legacy-2026-12` in open.ts, overview.ts and TasksController.tsx, and
 * the messages `tasks_recovered` and `tasks_recovered_mark` in messages/*.json.
 */
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import type { EditHistory } from '@osm-editor-kit/maid-model'
import { orderHash, type TaskFile } from '@osm-editor-kit/maid-tasks'
import { notify } from '@osm-editor-kit/maid-ui'
import { tasksOfEntity } from '../list.ts'
import { readProgress, writeStatusChanges } from '../local.ts'
import { m } from '../messages.ts'
import type { TaskStatus } from '../status.ts'
import type { LoadedList, SavedProgress, TasksStore } from '../store.ts'
import { decodeStatuses, encodeStatuses } from './codec.ts'
import { tasksDoneInData } from './recover.ts'

/** How long after the take-over the recovery is offered */
export const RECOVER_DAYS = 30

/** The storage key of a list's progress in versions before 2026-12. Read, never written (an older tab may). */
export function mirrorKey(listKey: string): string {
  return `maid:tasks:${listKey}`
}

/** The migration's own state per list, apart from the statuses */
function stateKey(listKey: string): string {
  return `maid:task-progress-legacy:${listKey}`
}

/** `l` the order hashes taken over, `r` until when the recovery is offered (ms), `d` the task ids it marked done */
type LegacyState = { l: string[]; r?: number; d: string[] }

function readState(storage: ModuleStorage, listKey: string): LegacyState {
  try {
    const value = JSON.parse(storage.getItem(stateKey(listKey)) ?? '{}') as Partial<LegacyState>
    return {
      l: Array.isArray(value.l) ? value.l : [],
      d: Array.isArray(value.d) ? value.d : [],
      ...(typeof value.r === 'number' ? { r: value.r } : {}),
    }
  } catch {
    return { l: [], d: [] }
  }
}

function writeState(storage: ModuleStorage, listKey: string, state: LegacyState) {
  storage.setItem(stateKey(listKey), JSON.stringify(state))
}

/** `s` the encoded statuses, `h` the order hash. Entries of even earlier versions also hold `l`, `a`, `g`: ignored. */
type MirrorText = { v: 1; s: string; h: string }

/** Writes an entry in the old format: only the tests use it */
export async function writeLegacyMirror(
  storage: ModuleStorage,
  listKey: string,
  hash: string,
  progress: SavedProgress,
): Promise<void> {
  const text: MirrorText = { v: 1, s: await encodeStatuses(progress.statuses), h: hash }
  storage.setItem(mirrorKey(listKey), JSON.stringify(text))
}

/** The old entry of a list for this order hash; undefined when there is none, for another order, or broken */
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
    return { statuses: await decodeStatuses(text.s, count) }
  } catch {
    return undefined
  }
}

/**
 * Takes the old entry of the list over for each of the files it may belong to (the file opened, the version before
 * it), once per order hash: a status kept by task id wins. Returns how many statuses were taken over. A second call
 * changes nothing, so a task set back to open afterwards stays open. The old entry stays as it is.
 */
export async function takeOverLegacy(
  storage: ModuleStorage,
  listKey: string,
  files: readonly (TaskFile | undefined)[],
  now = Date.now(),
): Promise<number> {
  let count = 0
  for (const file of files) {
    if (!file || storage.getItem(mirrorKey(listKey)) === null) continue
    const hash = orderHash(file)
    if (readState(storage, listKey).l.includes(hash)) continue
    const old = await readLegacyMirror(storage, listKey, hash, file.features.length)
    if (!old) continue
    // read again after the await: a status or a take-over written meanwhile wins
    const state = readState(storage, listKey)
    if (state.l.includes(hash)) continue
    const kept = readProgress(storage, listKey)
    const changes = new Map<string, TaskStatus>()
    file.features.forEach((task, index) => {
      const status = old.statuses[index]
      const id = task.properties.task_id
      if (status && status !== 'open' && !kept.has(id)) changes.set(id, status)
    })
    writeStatusChanges(storage, listKey, changes)
    writeState(storage, listKey, {
      ...state,
      l: [...state.l, hash],
      r: state.r ?? now + RECOVER_DAYS * 24 * 60 * 60 * 1000,
    })
    count += changes.size
  }
  return count
}

/** Forgets what the migration kept of a list, with the list */
export function forgetLegacy(storage: ModuleStorage, listKey: string) {
  storage.removeItem(mirrorKey(listKey))
  storage.removeItem(stateKey(listKey))
}

/** Asks whether to mark `count` tasks done; `mark` does it. Called again with a higher count as more data comes in. */
type Offer = (count: number, mark: () => void) => void

/** The offer as one toast per list, updated in place */
function toast(listKey: string): Offer {
  return (count, mark) =>
    notify.info(m.tasks_recovered({ count }), {
      id: `tasks-recovered-${listKey}`,
      lasting: true,
      action: { label: m.tasks_recovered_mark(), onClick: mark },
    })
}

/**
 * For a list taken over from the old format, while its recovery runs: finds open tasks whose change is in the
 * downloaded data (the base graph, what the server sent), now and whenever data is merged in, and offers in one toast
 * to mark them done. A task it marked is never marked again, so setting it back to open sticks. Returns the
 * unsubscribe.
 */
export function recoverLegacy(
  store: TasksStore,
  storage: ModuleStorage,
  history: EditHistory,
  list: LoadedList,
  offer: Offer = toast(list.listKey),
  now = Date.now(),
): () => void {
  const until = readState(storage, list.listKey).r
  if (until === undefined || now > until) return () => {}
  const pending = new Set<number>()

  const mark = () => {
    const state = store.getState()
    if (state.list !== list) return
    const marked = [...pending].filter((index) => state.statuses[index] === 'open')
    for (const index of marked) state.actions.setStatus(index, 'done')
    const legacy = readState(storage, list.listKey)
    const ids = marked.map((index) => list.file.features[index]!.properties.task_id)
    writeState(storage, list.listKey, { ...legacy, d: [...legacy.d, ...ids] })
    pending.clear()
  }

  const check = (seen?: ReadonlySet<string>) => {
    const state = store.getState()
    if (state.list !== list) return
    const done = new Set(readState(storage, list.listKey).d)
    const candidates = seen
      ? new Set([...seen].flatMap((id) => tasksOfEntity(list.refs, id)))
      : undefined
    const graph = history.base.graph
    const found = tasksDoneInData(
      list.file,
      state.statuses,
      (id) => graph?.hasEntity(id)?.tags,
      candidates,
    ).filter((index) => !done.has(list.file.features[index]!.properties.task_id))
    const before = pending.size
    for (const index of found) pending.add(index)
    if (pending.size > before) offer(pending.size, mark)
  }

  check()
  return history.on('merge', (seen) => check(seen))
}
