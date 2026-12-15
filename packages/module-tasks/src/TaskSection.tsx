import { ChevronRightIcon, ClipboardDocumentListIcon } from '@heroicons/react/20/solid'
import {
  type InspectorSectionProps,
  openDockView,
  TASKS_SURFACE,
  TASKS_TEXT,
} from '@osm-editor-kit/maid-ui'
import { DOCK_VIEW } from './dock-view.ts'
import { tasksOfEntity } from './list.ts'
import { m } from './messages.ts'
import { setBrowsing } from './overview.ts'
import { type TasksStore, useTasks } from './store.ts'
import { StatusBadge } from './TaskContent.tsx'

/** The most tasks one selection lists at once; the rest is counted */
const MAX_SHOWN = 5

/**
 * At the top of the inspector: a quiet hint that the selected feature belongs to a task of the open list, with the
 * task's title and status; a click makes it the current task in the dock's list. For several selected features, the
 * tasks of all of them. The work on a task happens in the dock, so it stays in view while other features are selected
 * (Tobias, 2026-11-26).
 *
 * The section has no `when`: the inspector asks that only when it renders itself, and a list often opens after the
 * feature was selected (a reload, a link). The component follows the list and renders nothing without a task.
 */
export function createTaskSection(store: TasksStore) {
  return function TaskSection({ entity, entities }: InspectorSectionProps) {
    const refs = useTasks(store, (state) => state.list?.refs)
    const features = useTasks(store, (state) => state.list?.file.features)
    const statuses = useTasks(store, (state) => state.statuses)
    const current = useTasks(store, (state) => state.current)
    if (!refs || !features) return null
    // the current task first
    const indexes = [
      ...new Set((entities ?? [entity]).flatMap((each) => tasksOfEntity(refs, each.id))),
    ].toSorted((a, b) => Number(b === current) - Number(a === current))
    if (indexes.length === 0) return null
    const open = (index: number) => {
      store.getState().actions.setCurrent(index)
      setBrowsing(false)
      openDockView(DOCK_VIEW)
    }
    return (
      <div
        data-testid="tasks-section"
        className={`-mx-3 flex flex-col border-t border-zinc-950/10 px-3 py-1.5 dark:border-white/10 ${TASKS_SURFACE}`}
      >
        <p className={`flex items-center gap-1.5 text-xs font-medium ${TASKS_TEXT}`}>
          <ClipboardDocumentListIcon aria-hidden="true" className="size-4 shrink-0" />
          {hintText(indexes, current, entities !== undefined)}
        </p>
        <ul className="flex flex-col">
          {indexes.slice(0, MAX_SHOWN).map((index) => {
            const task = features[index]
            const status = statuses[index]
            if (!task || status === undefined) return null
            const { task_id: id, title } = task.properties
            return (
              <li key={index} data-testid={`tasks-hint-${id}`}>
                {/* a row that leads to another view: the chevron points there (docs/design/disclosures.md) */}
                <button
                  type="button"
                  data-testid={`tasks-hint-open-${id}`}
                  title={`${title}\n${m.tasks_hint_open()}`}
                  onClick={() => open(index)}
                  className="-mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm/5 hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-white/10 touch:min-h-11"
                >
                  <span className="min-w-0 flex-1 truncate">{title}</span>
                  <StatusBadge status={status} />
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-zinc-500 dark:text-zinc-400"
                  />
                </button>
              </li>
            )
          })}
        </ul>
        {indexes.length > MAX_SHOWN && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {m.tasks_more_tasks({ count: indexes.length - MAX_SHOWN })}
          </p>
        )}
      </div>
    )
  }
}

/** What the hint says: the selection is the current task's, another task's, or of several tasks */
function hintText(indexes: readonly number[], current: number | null, several: boolean): string {
  if (several) return m.tasks_hint_selection({ count: indexes.length })
  if (indexes.length > 1) return m.tasks_hint_many({ count: indexes.length })
  return indexes[0] === current ? m.tasks_hint_current() : m.tasks_hint()
}
