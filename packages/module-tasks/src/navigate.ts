/** Going to a task: remember it, select its first OSM element and move the map to its geometry. */
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import { boundsOf, entityIdsOfTask } from './list.ts'
import type { TasksStore } from './store.ts'

export type GoDeps = {
  store: TasksStore
  select: (selection: string | readonly string[] | null) => void
  engine?: MaidEngine
  /** Whether an element is known to be gone from OSM (absence.ts): it is not selected, there is nothing to show */
  gone?: (id: string) => boolean
}

/**
 * Makes the task at `index` the current one. With an OSM element it selects the first one that is not known to be
 * gone (the inspector then shows the task); the map moves to the task's geometry in any case.
 */
export function goToTask(deps: GoDeps, index: number): void {
  const { store, select, engine, gone } = deps
  const list = store.getState().list
  const task = list?.file.features[index]
  if (!list || !task) return
  store.getState().actions.setCurrent(index)
  const ids = entityIdsOfTask(task)
  const first = ids.find((id) => !gone?.(id))
  if (first) select(first)
  // every element of the task is gone: nothing of the last task stays selected either
  else if (ids.length > 0) select(null)
  engine?.camera.fitBounds(boundsOf(task.geometry))
}

/** Goes back to the task before the current one, as `goToTask` goes to one */
export function goToPreviousTask(deps: GoDeps): void {
  const index = deps.store.getState().actions.goBack()
  if (index !== undefined) goToTask(deps, index)
}
