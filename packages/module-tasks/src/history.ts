/** What the open list does when the edit history changes, apart from React (TasksController calls it in an effect) */
import type { EditHistory } from '@osm-editor-kit/maid-model'
import { isApplied } from '@osm-editor-kit/maid-tasks'
import type { TasksStore } from './store.ts'

/**
 * Undo and redo: a task Apply set to done follows its edit (`followApplied`). A new base edit is not an undo: the
 * history started again after an upload, the edits were saved, so the statuses stay and the applied tasks are
 * settled (ADR 0021). Returns the unsubscribe.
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
