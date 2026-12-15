/**
 * What the open list does when the edit history changes, apart from React (TasksController calls these in effects,
 * the tests call them on a bare EditHistory).
 */
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import type { EditHistory } from '@osm-editor-kit/maid-model'
import { isApplied } from '@osm-editor-kit/maid-tasks'
import { tasksOfEntity } from './list.ts'
import { readProgress } from './local.ts'
import { tasksDoneInData } from './recover.ts'
import type { LoadedList, TasksStore } from './store.ts'

/**
 * Undo and redo: a task Apply set to done follows its edit (`followApplied`). A history that started again (`reset`
 * after an upload, a new base edit) is not an undo: the edits were saved, so the statuses stay and the applied tasks
 * are settled. Before 2026-12 the reset was followed like an undo: the graph is empty until the map loads again, so
 * every task Apply had made done fell back to open, and that was written to the browser's storage. Returns the
 * unsubscribe.
 */
export function followHistory(store: TasksStore, history: EditHistory): () => void {
  let base = history.base
  return history.on('historyjump', () => {
    if (history.base !== base) {
      base = history.base
      store.getState().actions.settleApplied()
      return
    }
    const graph = history.staging.graph
    store.getState().actions.followApplied(({ change }) => {
      if (change.kind === 'delete') return change.entityIds.every((id) => !graph.hasEntity(id))
      if (change.kind === 'create') return graph.hasEntity(change.entityId) !== undefined
      if (change.kind === 'none') return true
      if (change.kind === 'edit') {
        const at = history.history.indexOf(change.edit as never)
        return at >= 0 && at <= history.index
      }
      return change.entityIds.every((id) => {
        const entity = graph.hasEntity(id)
        return entity !== undefined && isApplied(entity.tags, change.option)
      })
    })
  })
}

/**
 * For a list whose progress was taken over from a version before 2026-12, for as long as `recoverUntil` says: sets
 * open tasks to done whose change is in the downloaded data (recover.ts), now and whenever data is merged in. Reads
 * the base graph, what the server sent, not the edits of this session. `told` gets the count of each batch. Returns
 * the unsubscribe.
 */
export function recoverFromData(
  store: TasksStore,
  storage: ModuleStorage,
  history: EditHistory,
  list: LoadedList,
  told: (count: number) => void,
  now: () => number = Date.now,
): () => void {
  const recover = (seen?: ReadonlySet<string>) => {
    const { recoverUntil } = readProgress(storage, list.listKey)
    if (recoverUntil === undefined || now() > recoverUntil) return
    const state = store.getState()
    if (state.list !== list) return
    const candidates = seen
      ? new Set([...seen].flatMap((id) => tasksOfEntity(list.refs, id)))
      : undefined
    const graph = history.base.graph
    const found = tasksDoneInData(
      list.file,
      state.statuses,
      (id) => graph?.hasEntity(id)?.tags,
      candidates,
    )
    for (const index of found) state.actions.setStatus(index, 'done')
    if (found.length > 0) told(found.length)
  }
  recover()
  return history.on('merge', (seen) => recover(seen))
}
