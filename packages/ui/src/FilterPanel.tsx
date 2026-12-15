import { EyeSlashIcon, PencilIcon } from '@heroicons/react/16/solid'
import { ArrowUturnLeftIcon, ArrowUturnRightIcon } from '@heroicons/react/20/solid'
import type { Filter, FilterState } from '@osm-editor-kit/maid-filters'
import { getLocale, m } from '@osm-editor-kit/maid-i18n'
import { twJoin } from 'tailwind-merge'
import { filterLabel } from './filter-label.ts'
import { PencilSlashIcon } from './PencilSlashIcon.tsx'
import { SegmentedControl, ToolButton, ToolGroup } from './Toolbar.tsx'

type Option = {
  state: FilterState
  label: string
  Icon: (props: React.SVGProps<SVGSVGElement>) => React.ReactNode
}

/** Read when the panel draws, as the language is set at mount */
const options = (): readonly Option[] => [
  { state: 'editable', label: m.ui_filter_editable(), Icon: PencilIcon },
  { state: 'readonly', label: m.ui_filter_readonly(), Icon: PencilSlashIcon },
  { state: 'hidden', label: m.ui_filter_hidden(), Icon: EyeSlashIcon },
]

/** The three states as the icon buttons of each filter's switch */
const stateOptions = () =>
  options().map((option) => ({
    value: option.state,
    label: option.label,
    icon: <option.Icon aria-hidden="true" className="size-4" />,
  }))

const ACTION =
  'cursor-pointer rounded-sm font-medium text-zinc-950 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-white'

export type FilterStep = { to: Record<string, FilterState> | null; run: () => void }

/** At most this many changes are named in a step's tooltip */
const NAMED = 4

/** One of the two buttons; grey when there is no step, its tooltip says what the filters will be then */
function StepButton(props: {
  step: FilterStep
  filters: readonly Filter[]
  states: Record<string, FilterState>
  kind: 'undo' | 'redo'
}) {
  const { step, filters, states, kind } = props
  const labels = new Map(options().map((option) => [option.state, option.label]))
  const changes = step.to
    ? filters
        .filter(
          (filter) =>
            (step.to?.[filter.id] ?? filter.state) !== (states[filter.id] ?? filter.state),
        )
        .map(
          (filter) =>
            `${filterLabel(filter)}: ${labels.get(step.to?.[filter.id] ?? filter.state) ?? ''}`,
        )
    : []
  const named = changes.slice(0, NAMED).join('; ')
  const rest = changes.length - NAMED
  return (
    <ToolButton
      label={
        step.to
          ? kind === 'undo'
            ? m.ui_filter_undo()
            : m.ui_filter_redo()
          : kind === 'undo'
            ? m.ui_filter_undo_none()
            : m.ui_filter_redo_none()
      }
      description={
        step.to
          ? m.ui_filter_step_effect({
              changes: rest > 0 ? `${named}; ${m.ui_filter_step_more({ count: rest })}` : named,
            })
          : undefined
      }
      icon={
        kind === 'undo' ? (
          <ArrowUturnLeftIcon className="size-5" />
        ) : (
          <ArrowUturnRightIcon className="size-5" />
        )
      }
      disabled={!step.to}
      onClick={step.run}
    />
  )
}

/** Lists the filters with a three-way switch each: what can be done with their objects on the map. */
export function FilterPanel(props: {
  filters: readonly Filter[]
  /** Current state per filter id */
  states: Record<string, FilterState>
  onChange: (id: string, state: FilterState) => void
  /** How many objects on the map each filter decides for; shown when given */
  counts?: Record<string, number>
  /** Several changes at once ("Reset"), one step for "Restore"; without it Reset calls onChange per filter */
  onChangeMany?: (changes: Record<string, FilterState>) => void
  /** The step back and the step forward of the filter changes; `to` is the states it leads to, null when there is none */
  undo?: FilterStep
  redo?: FilterStep
}) {
  const { filters, states, onChange, counts, onChangeMany, undo, redo } = props
  const current = (filter: Filter) => states[filter.id] ?? filter.state
  const differing = filters.filter((filter) => current(filter) !== filter.state)
  const stateChoices = stateOptions()

  return (
    <div>
      <div className="flex h-9 items-center justify-between gap-3 px-4 text-xs text-zinc-500 dark:text-zinc-400">
        <span>{m.ui_filter_first_match()}</span>
        <span className="flex shrink-0 items-center gap-4">
          {undo && redo ? (
            <ToolGroup label={m.ui_filter_history()}>
              <StepButton step={undo} filters={filters} states={states} kind="undo" />
              <StepButton step={redo} filters={filters} states={states} kind="redo" />
            </ToolGroup>
          ) : null}
          {differing.length > 0 ? (
            <button
              type="button"
              className={ACTION}
              onClick={() => {
                if (onChangeMany)
                  onChangeMany(Object.fromEntries(differing.map((f) => [f.id, f.state])))
                else for (const filter of differing) onChange(filter.id, filter.state)
              }}
            >
              {m.ui_filter_reset()}
            </button>
          ) : null}
        </span>
      </div>
      <ul className="columns-[18rem] gap-x-8 px-4 pb-4">
        {filters.map((filter) => {
          const state = current(filter)
          const count = counts?.[filter.id]
          const changed = state !== filter.state
          return (
            // the switch first, so the switches of a column line up and each row reads as one group
            <li key={filter.id} className="flex break-inside-avoid items-center gap-3 py-1.5">
              <SegmentedControl
                label={m.ui_filter_switch_label({ filter: filterLabel(filter) })}
                options={stateChoices}
                value={state}
                onSelect={(next) => onChange(filter.id, next)}
                className="shrink-0"
              />
              <span
                className={twJoin(
                  'min-w-0 truncate text-sm',
                  state === 'hidden'
                    ? 'text-zinc-500 dark:text-zinc-400'
                    : 'text-zinc-950 dark:text-white',
                )}
              >
                {filterLabel(filter)}
              </span>
              {changed ? (
                <span
                  role="img"
                  aria-label={m.ui_changed_from_default()}
                  title={m.ui_changed_from_default()}
                  className="-ml-1.5 size-1.5 shrink-0 rounded-full bg-blue-500"
                />
              ) : null}
              {count !== undefined ? (
                <span className="ml-auto shrink-0 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                  {count.toLocaleString(getLocale())}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
