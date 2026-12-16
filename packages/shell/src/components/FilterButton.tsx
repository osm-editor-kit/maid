import { FunnelIcon } from '@heroicons/react/20/solid'
import { createFilterSet, type FilterState } from '@osm-editor-kit/maid-filters'
import { m } from '@osm-editor-kit/maid-i18n'
import {
  FilterPanel,
  Flyout,
  settingsActions,
  toolButtonClass,
  Tooltip,
  useFlyoutRequest,
  useStoredShown,
} from '@osm-editor-kit/maid-ui'
import { useState } from 'react'
import { filterHistoryActions, useFilterSteps } from '../filter-history'
import { useEngine, useShell } from '../shell-context'
import { differsFromStored, writesFor } from '../url/shown'
import { useFiltersParam } from '../url/state'

const LINK_BUTTON =
  'cursor-pointer rounded-sm font-medium text-zinc-950 underline hover:no-underline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-white'

/**
 * What is editable, read-only or hidden. The states are the engine's; the URL keeps what differs.
 * A change is written to the URL and stored as the person's own choice. While the filters shown
 * differ from the stored choice, they come from a link: one quiet row at the top says so, and
 * "Use mine" goes back to the stored choice.
 */
/**
 * Changes the state of one filter as the panel's switch does: the engine, the URL and the person's stored choice. The
 * locked bubble (LockedBubble.tsx) uses it for "make editable" and "hide".
 */
export function useFilterChange() {
  const { engine } = useShell()
  const write = useFilterWrite()
  return (id: string, state: FilterState) => write(engine.filters.with(id, state).toParam())
}

/** Puts every filter back to the state the editor starts with, as one step that can be undone in the panel */
export function useFilterReset() {
  const write = useFilterWrite()
  return () => write('')
}

/** Sets the states of all filters (a filter set's `toParam`): the engine, the URL, the stored choice, the history */
function useFilterWrite() {
  const { editor, engine } = useShell()
  const [, setParam] = useFiltersParam()
  return (param: string) => {
    filterHistoryActions.record(engine.filters.toParam())
    const change = writesFor(param)
    engine.setFilters(createFilterSet(editor.filters, change.stored))
    void setParam(change.url)
    settingsActions.setShown('filters', change.stored)
  }
}

function Filters() {
  const { editor, engine, normalizeFilters } = useShell()
  const [, setParam] = useFiltersParam()
  const filters = useEngine((e) => e.filters)
  const hidden = useEngine((e) => ({ ...e.hiddenCounts() }))
  const stored = useStoredShown('filters')
  const change = useFilterChange()
  const { undoTo, redoTo } = useFilterSteps()
  if (editor.filters.length === 0)
    return <p className="p-3 text-xs text-zinc-500 dark:text-zinc-400">{m.shell_filters_none()}</p>
  const fromLink = differsFromStored(filters.toParam(), stored, '', normalizeFilters)
  const apply = (param: string) => {
    engine.setFilters(createFilterSet(editor.filters, param))
    void setParam(writesFor(param).url)
  }
  const stepTo = (param: string) => {
    const write = writesFor(param)
    engine.setFilters(createFilterSet(editor.filters, write.stored))
    void setParam(write.url)
    settingsActions.setShown('filters', write.stored)
  }
  const statesOf = (param: string | undefined) =>
    param === undefined ? null : createFilterSet(editor.filters, param).states()
  const step = (to: string | undefined, take: (now: string) => string | undefined) => ({
    to: statesOf(to),
    run: () => {
      const target = take(filters.toParam())
      if (target !== undefined) stepTo(target)
    },
  })
  return (
    <>
      {fromLink && (
        <p className="flex flex-wrap items-center gap-x-3 px-4 pt-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span>{m.shell_filters_from_link()}</span>
          <button type="button" className={LINK_BUTTON} onClick={() => apply(stored ?? '')}>
            {m.shell_filters_use_mine()}
          </button>
        </p>
      )}
      <FilterPanel
        // the editor's own list: its states are the defaults that "changed" and "Reset" compare with
        filters={editor.filters}
        states={filters.states()}
        counts={hidden}
        onChange={change}
        onChangeMany={(changes) => {
          // one step back for all of them, as one click made them
          filterHistoryActions.record(filters.toParam())
          const param = Object.entries(changes)
            .reduce((set, [id, state]) => set.with(id, state), filters)
            .toParam()
          const write = writesFor(param)
          engine.setFilters(createFilterSet(editor.filters, write.stored))
          void setParam(write.url)
          settingsActions.setShown('filters', write.stored)
        }}
        undo={step(undoTo, filterHistoryActions.undo)}
        redo={step(redoTo, filterHistoryActions.redo)}
      />
    </>
  )
}

/**
 * The top bar's filter button. It opens the filters in a flyout and shows how many differ from
 * what the editor starts with. A small dot marks filters that come from a link and differ from
 * the stored choice.
 */
export function FilterButton() {
  const { editor, normalizeFilters } = useShell()
  const shown = useEngine((e) => e.filters.toParam())
  const stored = useStoredShown('filters')
  const [open, setOpen] = useState(false)
  useFlyoutRequest('filters', () => setOpen(true))
  if (editor.filters.length === 0) return null
  const changed = shown ? shown.split(',').length : 0
  const fromLink = differsFromStored(shown, stored, '', normalizeFilters)
  const base = changed > 0 ? m.shell_filters_changed({ count: changed }) : m.shell_filters()
  const about = m.shell_filters_about()
  return (
    <Tooltip
      label={base}
      description={fromLink ? `${about}\n${m.shell_filters_from_link_note()}` : about}
      placement="bottom"
    >
      <Flyout
        label={m.shell_filters()}
        placement="bottom-end"
        className="w-[46rem]"
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            aria-label={
              fromLink
                ? changed > 0
                  ? m.shell_filters_changed_from_link({ count: changed })
                  : m.shell_filters_from_link_label()
                : base
            }
            className={toolButtonClass(false, changed > 0)}
          >
            <FunnelIcon aria-hidden="true" className="size-5" />
            {changed > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-blue-600 px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums ring-2 ring-white dark:ring-zinc-900">
                {changed}
              </span>
            )}
            {fromLink && (
              // on the corner opposite the count, in the style of the save button's dot; the tooltip says it
              // the button's label and the tooltip say it; the data attribute is the mark's hook for checks
              <span
                aria-hidden="true"
                data-from-link=""
                className="absolute -top-1 -left-1 size-2.5 rounded-full bg-blue-600 ring-2 ring-white dark:ring-zinc-900"
              />
            )}
          </button>
        }
      >
        <div className="px-4 pt-4 pb-1">
          <h2 className="text-base font-semibold">{m.shell_filters()}</h2>
          <p className="text-zinc-500 dark:text-zinc-400">{m.shell_filters_intro()}</p>
        </div>
        <Filters />
      </Flyout>
    </Tooltip>
  )
}
