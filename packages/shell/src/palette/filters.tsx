import { FunnelIcon } from '@heroicons/react/20/solid'
import type { FilterState } from '@osm-editor-kit/maid-filters'
import { m } from '@osm-editor-kit/maid-i18n'
import { filterLabel, type PaletteEntry } from '@osm-editor-kit/maid-ui'
import { useFilterChange, useFilterReset } from '../components/FilterButton'
import { useEngine, useShell } from '../shell-context'

const STATES: readonly FilterState[] = ['editable', 'readonly', 'hidden']

function stateLabel(state: FilterState) {
  if (state === 'editable') return m.ui_filter_editable()
  return state === 'readonly' ? m.ui_filter_readonly() : m.ui_filter_hidden()
}

function changeLabel(state: FilterState, filter: string, options?: { locale: 'en' }) {
  if (state === 'editable') return m.palette_filter_editable({ filter }, options)
  return state === 'readonly'
    ? m.palette_filter_readonly({ filter }, options)
    : m.palette_filter_hide({ filter }, options)
}

/** Each filter's two other states as a row, with the state it has now, and the reset of all of them */
export function useFilterEntries(): PaletteEntry[] {
  const { editor } = useShell()
  const states = useEngine((e) => e.filters.states())
  const changed = useEngine((e) => e.filters.toParam() !== '')
  const change = useFilterChange()
  const reset = useFilterReset()
  const group = { id: 'filters', label: m.shell_filters() }
  if (editor.filters.length === 0) return []
  return [
    {
      id: 'filter:reset',
      group,
      label: m.palette_filter_reset(),
      keywords: [m.palette_filter_reset({}, { locale: 'en' })],
      icon: <FunnelIcon />,
      searchOnly: true,
      reason: changed ? undefined : m.palette_filter_unchanged(),
      run: reset,
    },
    ...editor.filters.flatMap((filter) => {
      const label = filterLabel(filter)
      const now = states[filter.id] ?? filter.state
      return STATES.filter((state) => state !== now).map((state): PaletteEntry => ({
        id: `filter:${filter.id}:${state}`,
        group,
        label: changeLabel(state, label),
        keywords: [filter.id, changeLabel(state, '', { locale: 'en' })],
        detail: stateLabel(now),
        icon: <FunnelIcon />,
        searchOnly: true,
        // many rows: the commands and the feature types of the same word come first
        weight: 2,
        stays: true,
        run: () => change(filter.id, state),
      }))
    }),
  ]
}
