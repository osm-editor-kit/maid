import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  EllipsisHorizontalIcon,
  ViewfinderCircleIcon,
} from '@heroicons/react/20/solid'
import type { EntityInfo } from '@osm-editor-kit/maid-renderer'
import { type DockViewProps, Flyout, notify, TASKS_SURFACE } from '@osm-editor-kit/maid-ui'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { isGone, isOsmElement, lookUp, whenTilesSettled } from './absence.ts'
import { AbsenceMark } from './AbsenceNotice.tsx'
import { TASK_KEYS } from './keys.ts'
import { websiteOfApi } from './links.ts'
import {
  countStatuses,
  entityIdsOfTask,
  ignoredTasks,
  type TasksFilter,
  nextOpenIndex,
  previousIndex,
  visibleIndexes,
} from './list.ts'
import { ListOverview } from './ListOverview.tsx'
import { m } from './messages.ts'
import { goToPreviousTask, goToTask } from './navigate.ts'
import { forgetList, type OpenDeps, sortFromHere } from './open.ts'
import { refreshKept, setBrowsing, useOverview } from './overview.ts'
import { absencesOf, type Shared, useAbsences, useSharedEngine } from './shared.ts'
import type { TaskStatus } from './status.ts'
import { type TasksStore, useTasks } from './store.ts'
import {
  nextKeyHint,
  ShortcutKey,
  StatusBadge,
  TaskContent,
  TaskLinks,
  statusLabel,
} from './TaskContent.tsx'
import { useTaskKey } from './use-task-key.ts'

/**
 * The row of the current task: a blue fill with a blue edge and a bar on the left, and the title in bold, so it stands
 * out in a long list in light and dark mode (the faint fill before was easy to miss, Tobias 2026-12-02)
 */
const CURRENT_ROW =
  'bg-blue-100 font-semibold text-blue-950 shadow-[inset_3px_0_0_var(--color-blue-600)] ring-1 ring-blue-600/40 ring-inset dark:bg-blue-500/25 dark:text-white dark:shadow-[inset_3px_0_0_var(--color-blue-400)] dark:ring-blue-400/50'

/** Rows drawn at first and added by "Show more" (a list can hold 20 000 tasks) */
export const ROW_LIMIT = 200
/** How far down the list the current row is still drawn without "Show more", and the rows drawn after it */
const CURRENT_ROW_LIMIT = 2000
const ROWS_AFTER_CURRENT = 50

const BUTTON =
  'cursor-pointer rounded-lg border border-zinc-950/10 px-2.5 py-1 text-sm hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/5'

/** A button in the list's head: small, the head stays short */
const SMALL_BUTTON =
  'cursor-pointer rounded-md border border-zinc-950/10 px-1.5 py-0.5 text-xs hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-white/15 dark:hover:bg-white/5'

/** The ignored tasks as JSON text, for a chat or a script that makes the next list (`ignoredTasks`) */
function ignoredText(
  file: Parameters<typeof ignoredTasks>[0],
  statuses: Parameters<typeof ignoredTasks>[1],
) {
  return `${JSON.stringify(ignoredTasks(file, statuses), null, 2)}\n`
}

function copyIgnored(text: string) {
  navigator.clipboard.writeText(text).then(
    () => notify.done(m.tasks_ignored_copied()),
    (error: unknown) => notify.failed(error),
  )
}

/** Saves the text as a file through a temporary link: no request, the data stays in the browser */
function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

/** The dock tab "Tasks": the list's head (title, progress, counts, filter), the rows and the current task */
export function createTasksView(store: TasksStore, shared: Shared, deps?: OpenDeps) {
  return function TasksView({ editor, select, selected, readOnly }: DockViewProps) {
    const list = useTasks(store, (state) => state.list)
    const error = useTasks(store, (state) => state.error)
    const loading = useTasks(store, (state) => state.loading)
    const browsing = useOverview((state) => state.browsing)
    // the overview of the lists: without an open list, or asked for with "<" beside the list's title
    if (deps && ((!list && loading === undefined && !error) || (list && browsing))) {
      return (
        <div data-testid="tasks-view" className={`h-full min-h-0 overflow-y-auto ${TASKS_SURFACE}`}>
          <ListOverview deps={deps} />
        </div>
      )
    }
    if (!list) {
      return (
        <div
          data-testid="tasks-view"
          className={`flex flex-col gap-3 p-4 text-sm ${TASKS_SURFACE}`}
        >
          {loading !== undefined && <p>{m.tasks_loading({ file: loading })}</p>}
          {error && <ErrorBanner store={store} />}
          {loading === undefined && !error && (
            <p className="text-zinc-500 dark:text-zinc-400">{m.tasks_empty()}</p>
          )}
        </div>
      )
    }
    return (
      // two columns from md up: the list with its head on the left, the current task on the right, each scrolling on
      // its own, so the task stays in view while the map is clicked elsewhere (Tobias, 2026-11-26). Narrower, one
      // column that scrolls as a whole.
      <div
        data-testid="tasks-view"
        className={`flex h-full min-h-0 flex-col overflow-y-auto text-sm md:overflow-hidden ${TASKS_SURFACE}`}
      >
        {error && (
          <div className="shrink-0 p-4 pb-0">
            <ErrorBanner store={store} />
          </div>
        )}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-[minmax(0,1fr)]">
          <section
            aria-label={m.tasks_list_label()}
            data-testid="tasks-list"
            className="flex min-h-0 flex-col border-zinc-950/10 md:border-r dark:border-white/15"
          >
            {/* the head stays while the rows scroll under it */}
            <div className="shrink-0 border-b border-zinc-950/10 px-4 py-2.5 dark:border-white/15">
              <Head store={store} deps={deps} />
            </div>
            <div data-tasks-rows className="min-h-0 flex-1 overflow-y-auto px-2 py-2 md:px-3">
              <Rows store={store} shared={shared} select={select} />
            </div>
          </section>
          <section
            aria-label={m.tasks_detail_label()}
            data-testid="tasks-detail"
            className="flex min-h-0 flex-col border-t border-zinc-950/10 md:border-t-0 dark:border-white/15"
          >
            <Detail
              store={store}
              shared={shared}
              editor={editor}
              selected={selected}
              readOnly={readOnly}
              select={select}
            />
          </section>
        </div>
      </div>
    )
  }
}

function ErrorBanner({ store }: { store: TasksStore }) {
  const error = useTasks(store, (state) => state.error)
  if (!error) return null
  return (
    <div
      role="alert"
      data-testid="tasks-error"
      className="flex flex-col gap-1.5 rounded-lg border border-red-300 bg-red-50 p-3 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
    >
      <p className="font-medium">{m.tasks_error_title({ file: error.fileName })}</p>
      <ul className="font-mono text-xs break-all">
        {error.errors.slice(0, 5).map((item, index) => (
          <li key={index}>{`${item.path}: ${item.message}`}</li>
        ))}
      </ul>
      {(error.omitted !== undefined || error.errors.length > 5) && (
        <p className="text-xs">
          {m.tasks_error_more({ count: error.errors.length - 5 + (error.omitted ?? 0) })}
        </p>
      )}
      <div>
        <button
          type="button"
          data-testid="tasks-error-close"
          onClick={() => store.getState().actions.closeError()}
          className={BUTTON}
        >
          {m.tasks_error_close()}
        </button>
      </div>
    </div>
  )
}

function Head({ store, deps }: { store: TasksStore; deps?: OpenDeps }) {
  const list = useTasks(store, (state) => state.list)
  const statuses = useTasks(store, (state) => state.statuses)
  const filter = useTasks(store, (state) => state.filter)
  if (!list) return null
  const counts = countStatuses(statuses)
  const handled = counts.total - counts.open
  const setFilter = (next: TasksFilter) => store.getState().actions.setFilter(next)
  // compact: the head stays above the rows in a low dock, so it takes as few lines as it can
  return (
    <header data-testid="tasks-head" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        {deps && (
          <button
            type="button"
            data-testid="tasks-to-overview"
            aria-label={m.tasks_overview_title()}
            title={m.tasks_overview_title()}
            onClick={() => setBrowsing(true)}
            className="-ml-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-5" />
          </button>
        )}
        <h2
          data-testid="tasks-title"
          className="min-w-0 flex-1 truncate text-sm/5 font-semibold"
          title={list.file.maid_tasks.title}
        >
          {list.file.maid_tasks.title}
        </h2>
        <span className="flex shrink-0 items-center gap-1">
          <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {m.tasks_progress({ done: handled, total: counts.total })}
          </span>
          <ListMenu store={store} deps={deps} />
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={counts.total}
        aria-valuenow={handled}
        aria-label={m.tasks_progress({ done: handled, total: counts.total })}
        data-testid="tasks-progress"
        className="h-1.5 overflow-hidden rounded-full bg-zinc-950/10 dark:bg-white/15"
      >
        <div
          className="h-full bg-emerald-500"
          style={{ width: `${counts.total === 0 ? 0 : (handled / counts.total) * 100}%` }}
        />
      </div>
      {/* the counts are the filter: one at a time, "show all" goes back (Tobias, 2026-11-26) */}
      <div className="flex flex-wrap items-center gap-1 text-xs" data-testid="tasks-counts">
        {(['open', 'done', 'ignored', 'skipped'] as const).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filter === status}
            data-testid={`tasks-filter-${status}`}
            onClick={() => setFilter(filter === status ? 'all' : status)}
            className={`cursor-pointer rounded-md px-1.5 py-0.5 focus-visible:outline-2 focus-visible:outline-blue-500 ${
              filter === status
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                : 'hover:bg-zinc-950/5 dark:hover:bg-white/10'
            }`}
          >
            <span data-testid={`tasks-count-${status}`} className="font-semibold tabular-nums">
              {counts[status]}
            </span>{' '}
            <span className={filter === status ? '' : 'text-zinc-500 dark:text-zinc-400'}>
              {statusLabel(status)}
            </span>
          </button>
        ))}
        {filter !== 'all' && (
          <button
            type="button"
            data-testid="tasks-filter-all"
            onClick={() => setFilter('all')}
            className={`ml-auto ${SMALL_BUTTON}`}
          >
            {m.tasks_filter_show_all()}
          </button>
        )}
      </div>
    </header>
  )
}

/** A row of the list's menu */
const MENU_ROW =
  'flex w-full cursor-pointer items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50 dark:hover:bg-white/10'

/**
 * "⋯" beside the list's title: what belongs to the whole list, in one place (Tobias, 2026-11-26): sort it
 * again from where the map is, copy or download the ignored tasks (for whoever makes the next list), and delete the list from this browser (a second click confirms).
 */
function ListMenu({ store, deps }: { store: TasksStore; deps?: OpenDeps }) {
  const list = useTasks(store, (state) => state.list)
  const statuses = useTasks(store, (state) => state.statuses)
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  if (!list) return null
  const ignored = countStatuses(statuses).ignored
  const close = () => {
    setOpen(false)
    setAsking(false)
  }
  const forget = () => {
    if (!asking) {
      setAsking(true)
      return
    }
    close()
    const { listKey } = list
    store.getState().actions.close()
    if (deps) void forgetList(deps, listKey).then(() => refreshKept(deps))
  }
  return (
    <Flyout
      label={m.tasks_list_menu()}
      placement="bottom-end"
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      className="w-64 p-1"
      trigger={
        <button
          type="button"
          data-testid="tasks-list-menu"
          aria-label={m.tasks_list_menu()}
          title={m.tasks_list_menu()}
          className="grid size-7 cursor-pointer place-items-center rounded-md text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <EllipsisHorizontalIcon aria-hidden="true" className="size-5" />
        </button>
      }
    >
      <div className="flex flex-col">
        {deps && (
          <button
            type="button"
            data-testid="tasks-sort-here"
            title={m.tasks_sort_here_hint()}
            onClick={() => {
              close()
              sortFromHere(deps)
            }}
            className={MENU_ROW}
          >
            {m.tasks_sort_here()}
          </button>
        )}
        <button
          type="button"
          data-testid="tasks-ignored-copy"
          disabled={ignored === 0}
          title={m.tasks_ignored_copy_hint()}
          onClick={() => {
            close()
            copyIgnored(ignoredText(list.file, statuses))
          }}
          className={MENU_ROW}
        >
          {m.tasks_ignored_copy()}
        </button>
        <button
          type="button"
          data-testid="tasks-ignored-download"
          disabled={ignored === 0}
          title={m.tasks_ignored_download_hint()}
          onClick={() => {
            close()
            downloadText(
              `${list.file.maid_tasks.list_id}-ignored.json`,
              ignoredText(list.file, statuses),
            )
          }}
          className={MENU_ROW}
        >
          {m.tasks_ignored_download()}
        </button>
        <div className="my-1 border-t border-zinc-950/10 dark:border-white/10" />
        <button
          type="button"
          data-testid="tasks-list-delete"
          title={m.tasks_recent_delete_hint()}
          onClick={forget}
          className={`${MENU_ROW} ${asking ? 'bg-red-600 text-white hover:bg-red-700 dark:hover:bg-red-700' : 'text-red-700 dark:text-red-300'}`}
        >
          {asking ? m.tasks_recent_delete_confirm() : m.tasks_list_delete()}
        </button>
      </div>
    </Flyout>
  )
}

function Rows({
  store,
  shared,
  select,
}: {
  store: TasksStore
  shared: Shared
  select: DockViewProps['select']
}) {
  const list = useTasks(store, (state) => state.list)
  const statuses = useTasks(store, (state) => state.statuses)
  const filter = useTasks(store, (state) => state.filter)
  const current = useTasks(store, (state) => state.current)
  const order = useTasks(store, (state) => state.order)
  const absences = useAbsences(shared)
  const [limit, setLimit] = useState({ key: '', rows: ROW_LIMIT })
  const currentRow = useRef<HTMLButtonElement>(null)
  // the current task's row stays in view in the scrolling list: a pick on the map or "Next open task" moves it there
  useEffect(
    function showTheCurrentRow() {
      // only the list's own scroller moves, not the dock around it (in one column the whole view scrolls)
      const row = currentRow.current
      const scroller = row?.closest<HTMLElement>('[data-tasks-rows]')
      if (!row || !scroller) return
      const box = scroller.getBoundingClientRect()
      const at = row.getBoundingClientRect()
      // with one row more on each side: the task before it, and the one "Next open task" goes to
      const top = at.top - at.height
      const bottom = at.bottom + at.height
      if (top < box.top) scroller.scrollTop -= box.top - top
      else if (bottom > box.bottom) scroller.scrollTop += bottom - box.bottom
    },
    [current, order],
  )
  if (!list) return null
  // a new list or filter starts with the first rows again
  const key = `${list.listKey}:${filter}`
  const asked = limit.key === key ? limit.rows : ROW_LIMIT
  const indexes = visibleIndexes(statuses, filter, order)
  // the current task's row and some after it are drawn too, up to a size the dock still draws fast
  const at = current === null ? -1 : indexes.indexOf(current)
  const rows = Math.max(asked, at < CURRENT_ROW_LIMIT ? at + ROWS_AFTER_CURRENT : 0)
  const shown = indexes.slice(0, rows)
  return (
    <div className="flex flex-col gap-1">
      {indexes.length === 0 && (
        <p className="text-zinc-500 dark:text-zinc-400">{m.tasks_no_rows()}</p>
      )}
      <ul data-testid="tasks-rows" className="flex flex-col">
        {shown.map((index) => {
          const task = list.file.features[index]
          const status: TaskStatus | undefined = statuses[index]
          if (!task || !status) return null
          const id = task.properties.task_id
          return (
            <li key={id}>
              <button
                type="button"
                data-testid={`tasks-row-${id}`}
                data-status={status}
                aria-current={current === index ? 'true' : undefined}
                ref={current === index ? currentRow : undefined}
                onClick={() =>
                  goToTask(
                    {
                      store,
                      select,
                      engine: shared.engine,
                      gone: (each) => isGone(absencesOf(shared).get(each)),
                    },
                    index,
                  )
                }
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left focus-visible:outline-2 focus-visible:outline-blue-500 ${current === index ? CURRENT_ROW : 'hover:bg-zinc-950/5 dark:hover:bg-white/5'}`}
              >
                <span className="min-w-0 truncate">{task.properties.title}</span>
                <span className="flex shrink-0 items-center gap-1">
                  <AbsenceMark absences={entityIdsOfTask(task).map((each) => absences.get(each))} />
                  <StatusBadge status={status} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {indexes.length > shown.length && (
        <div>
          <button
            type="button"
            data-testid="tasks-show-more"
            onClick={() => setLimit({ key, rows: rows + ROW_LIMIT })}
            className={BUTTON}
          >
            {m.tasks_show_more({ count: indexes.length - shown.length })}
          </button>
        </div>
      )}
    </div>
  )
}

const NO_SUBSCRIPTION = () => () => {}
const NO_VERSION = () => 0

/**
 * The engine's version, as an external store: it moves on every edit and when data loads, so the task's feature and
 * the option diffs follow Apply, undo, a change in the inspector and a way that arrives after the task was picked.
 */
function useEngineVersion(engine: Shared['engine']): number {
  return useSyncExternalStore(
    engine?.subscribe ?? NO_SUBSCRIPTION,
    engine?.getVersion ?? NO_VERSION,
    engine?.getVersion ?? NO_VERSION,
  )
}

/**
 * The feature a task's options apply to in the dock: the task's feature that is selected, or else its first one that
 * is loaded. So Apply works while something else is selected on the map.
 */
function taskTarget(
  engine: Shared['engine'],
  ids: readonly string[],
  selected: readonly string[],
  // the engine's version it is read at: passed so that a new version reads it again (React Compiler memoizes on it)
  version: number,
): EntityInfo | undefined {
  if (!engine || version < 0) return undefined
  const id = ids.find((each) => selected.includes(each)) ?? ids.find((each) => engine.entity(each))
  return id === undefined ? undefined : engine.entity(id)
}

/**
 * The current task, beside the list: its heading (title with status, links, the focus button) stays, the
 * description, the actions and the action bar with "Next open task" scroll under it. All the work on a task happens here, whatever is selected on the
 * map; the inspector only points here (TaskSection). Without a current task it offers the next open one.
 */
function Detail({
  store,
  shared,
  editor,
  selected,
  readOnly,
  select,
}: {
  store: TasksStore
  shared: Shared
  editor: DockViewProps['editor']
  selected: readonly string[]
  readOnly: DockViewProps['readOnly']
  select: DockViewProps['select']
}) {
  const list = useTasks(store, (state) => state.list)
  const statuses = useTasks(store, (state) => state.statuses)
  const current = useTasks(store, (state) => state.current)
  const order = useTasks(store, (state) => state.order)
  const trail = useTasks(store, (state) => state.trail)
  const engine = useSharedEngine(shared)
  const version = useEngineVersion(engine)
  const absences = useAbsences(shared)
  const task = current === null ? undefined : list?.file.features[current]
  const ids = task ? entityIdsOfTask(task) : []
  const idsKey = ids.join(' ')
  // the task's elements that the map's data did not bring: looked up by themselves, so a deleted one says so
  useEffect(
    function lookUpAbsentElements() {
      const source = shared.engine
      if (!source || idsKey === '') return
      const wanted = idsKey.split(' ').filter(isOsmElement)
      if (wanted.every((id) => source.entity(id) !== undefined)) return
      return whenTilesSettled(source, () => {
        for (const id of wanted) {
          void lookUp(absencesOf(shared), source, id).then(() => {
            // a selected element that is gone would wait in the inspector for data that never comes
            const selection = source.selection
            if (!selection.includes(id) || !isGone(absencesOf(shared).get(id))) return
            const rest = selection.filter((each) => each !== id)
            select(rest.length > 0 ? rest : null)
          })
        }
      })
    },
    [engine, idsKey, select, shared, shared.engine],
  )
  // the same order as the list beside it (walk.ts)
  const next = nextOpenIndex(statuses, current, order)
  const previous = previousIndex(trail, current, order)
  const previousTask = previous === undefined ? undefined : list?.file.features[previous]
  const goDeps = {
    store,
    select,
    engine: shared.engine,
    gone: (each: string) => isGone(absencesOf(shared).get(each)),
  }
  const go = (index: number) => goToTask(goDeps, index)
  const goNext = () => {
    if (next !== undefined) go(next)
  }
  // Shift+N: the same as "Next open task" and the "Next" that replaces a status just set (keys.ts)
  useTaskKey('next', () => {
    if (next === undefined) return false
    goNext()
  })
  const nextButton = (
    <button
      type="button"
      data-testid="tasks-next"
      disabled={next === undefined}
      title={next === undefined ? m.tasks_none_open() : nextKeyHint()}
      aria-keyshortcuts={TASK_KEYS.next}
      onClick={goNext}
      className={`${BUTTON} inline-flex items-center gap-1.5`}
    >
      {m.tasks_next()}
      <ShortcutKey shortcut={TASK_KEYS.next} />
    </button>
  )
  const status = current === null ? undefined : statuses[current]
  if (current === null || !task || status === undefined) {
    return (
      <div data-testid="tasks-current-none" className="flex flex-col items-start gap-3 p-4">
        <p className="text-zinc-500 dark:text-zinc-400">{m.tasks_detail_empty()}</p>
        {nextButton}
      </div>
    )
  }
  const target = taskTarget(engine, ids, selected, version)
  const absent = ids.flatMap((id) => {
    const absence = absences.get(id)
    return absence && !engine?.entity(id) ? [{ id, absence }] : []
  })
  const onTask = ids.length > 0 && ids.every((id) => selected.includes(id))
  return (
    <div data-testid="tasks-current" className="flex min-h-0 flex-1 flex-col">
      {/* the heading stays while the task scrolls under it */}
      <header className="flex shrink-0 flex-wrap items-start gap-x-0.5 gap-y-1 border-b border-zinc-950/10 px-4 py-2.5 dark:border-white/15">
        <h3 className="min-w-48 flex-1 text-sm/5 font-semibold break-words">
          {task.properties.title}{' '}
          <span className="inline-block align-middle">
            <StatusBadge status={status} />
          </span>
        </h3>
        <TaskLinks task={task} />
        <span className="flex shrink-0 items-center gap-0.5">
          {/* in the heading, so it is in view in a low dock too */}
          <button
            type="button"
            data-testid="tasks-previous"
            disabled={!previousTask}
            title={
              previousTask
                ? m.tasks_previous_to({ title: previousTask.properties.title })
                : m.tasks_previous_none()
            }
            onClick={() => goToPreviousTask(goDeps)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            {m.tasks_previous()}
          </button>
          <button
            type="button"
            data-testid="tasks-show"
            // selects the task's feature again and moves the map to it, after clicks elsewhere on the map; nothing
            // to do while it is selected
            onClick={() => go(current)}
            disabled={onTask}
            aria-label={ids.length > 0 ? m.tasks_select_task_feature() : m.tasks_show_task()}
            title={ids.length > 0 ? m.tasks_select_task_feature() : m.tasks_show_task()}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ViewfinderCircleIcon aria-hidden="true" className="size-5" />
          </button>
        </span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <TaskContent
          // a new task starts without the message of the last one
          key={current}
          store={store}
          index={current}
          entity={target}
          editor={editor}
          readOnly={readOnly}
          hasRefs={ids.length > 0}
          select={select}
          hover={(id) => shared.engine?.setHover(id)}
          headed={false}
          onNext={goNext}
          hasNext={next !== undefined}
          absent={absent}
          website={websiteOfApi(engine?.options.apiUrl ?? '')}
          onRetry={(id) => {
            if (shared.engine) void lookUp(absencesOf(shared), shared.engine, id)
          }}
        />
      </div>
    </div>
  )
}
