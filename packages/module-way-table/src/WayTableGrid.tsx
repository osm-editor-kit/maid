import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/16/solid'
import type { Graph } from '@osm-editor-kit/maid-model'
import { DisclosureChevron, type TagSuggestSource, Tooltip } from '@osm-editor-kit/maid-ui'
import { type KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Cell } from './cell-state.ts'
import {
  REFERENCE_RING_BODY_CLASS,
  REFERENCE_RING_TOP_CLASS,
  REMOVED_ROW_KEY_CLASS,
} from './cell-tone.ts'
import { m } from './messages.ts'
import type { PlanResult } from './plan.ts'
import type { GroupId, Row, RowGroup } from './rows.ts'
import {
  NEXT_WAY_ARIA_KEYS,
  NEXT_WAY_SHORTCUT,
  PREVIOUS_WAY_ARIA_KEYS,
  PREVIOUS_WAY_SHORTCUT,
  wayStepOf,
} from './step-key.ts'
import type { TableColumn, TableView } from './table.ts'
import { takeOptions } from './take.ts'
import type { Direction } from './types.ts'
import type { WayTableActions } from './way-table-store.ts'
import { WayTableCell } from './WayTableCell.tsx'
import { WayTableColumnName } from './WayTableColumnName.tsx'
import { WayTableEnd } from './WayTableEnd.tsx'
import { cellPlan } from './write.ts'

export type WayTableGridProps = {
  readonly table: TableView
  readonly graph: Graph
  readonly groups: readonly RowGroup[]
  readonly folded: Readonly<Partial<Record<GroupId, boolean>>>
  /** "Highlight changes" is on: the cells show their changes (the rows carry them, buildRows with `before`) */
  readonly showChanges: boolean
  readonly limit: number
  readonly actions: WayTableActions
  readonly onApply: (plan: PlanResult, annotation: string) => void
  readonly onSelect: (id: string) => void
  readonly onHighlight: (ids: readonly string[] | null) => void
  /** The Tags sheet's value suggestions for the cells; absent: none */
  readonly suggest?: TagSuggestSource
}

type Slot =
  | { readonly kind: 'key' }
  | { readonly kind: 'end'; readonly side: Direction }
  | { readonly kind: 'way'; readonly column: TableColumn }

const STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

/** The cell key of the first cell on screen: where the Tab key lands when no cell was used yet */
function firstCellKey(
  groups: readonly RowGroup[],
  folded: WayTableGridProps['folded'],
  columns: readonly TableColumn[],
): string | undefined {
  const group = groups.find((item) => !folded[item.id] && item.rows.length > 0)
  const row = group?.rows[0]
  const column = columns[0]
  return row && column ? cellKey(row.key, column.id) : undefined
}

function cellKey(rowKey: string, columnId: string): string {
  return `${rowKey}\u0000${columnId}`
}

/** Moves the focus one cell in a direction, across the visible rows (a folded group has none) */
function moveFocus(
  table: HTMLElement,
  from: HTMLTableCellElement,
  [dRow, dCol]: readonly [number, number],
) {
  const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tr[data-row-key]'))
  const row = from.parentElement
  const r = rows.findIndex((item) => item === row)
  if (r < 0) return
  const cellsOf = (item: HTMLTableRowElement) =>
    Array.from(item.querySelectorAll<HTMLTableCellElement>('td[data-cell]'))
  const c = cellsOf(rows[r] as HTMLTableRowElement).indexOf(from)
  const nextRow = rows[Math.min(rows.length - 1, Math.max(0, r + dRow))]
  if (!nextRow) return
  const cells = cellsOf(nextRow)
  const next = cells[Math.min(cells.length - 1, Math.max(0, c + dCol))]
  next?.focus()
}

/**
 * The table: a header with one column per way (and the ends of the chain), one group per heading, one row per key.
 * The key column sticks to the left and the table scrolls sideways. Arrows move between cells, Escape leaves a cell.
 */
export function WayTableGrid(props: WayTableGridProps) {
  const {
    table,
    graph,
    groups,
    suggest,
    folded,
    showChanges,
    limit,
    actions,
    onApply,
    onSelect,
    onHighlight,
  } = props
  const [active, setActive] = useState<string | null>(null)
  // the reference's place among the columns: a new selection can move it with the same id and number of columns
  const referenceIndex = table.columns.findIndex((column) => column.id === table.referenceId)
  // the reference's column is scrolled into view beside the key column: on a phone the ends and the ways before it
  // would otherwise fill the screen, and the column the person selected would be off to the right
  const referenceHeader = useRef<HTMLTableCellElement>(null)
  useEffect(() => {
    const header = referenceHeader.current
    const scroller = header?.closest<HTMLElement>('[data-way-table-scroll]')
    const key = header?.parentElement?.firstElementChild as HTMLElement | null | undefined
    if (!header || !scroller || !key) return
    const left = header.offsetLeft - key.offsetWidth
    const right = header.offsetLeft + header.offsetWidth
    if (scroller.scrollLeft > left || scroller.scrollLeft + scroller.clientWidth < right) {
      scroller.scrollLeft = left
    }
  }, [table.referenceId, referenceIndex])
  // the ring around the selected way's column, with round corners and a bottom edge, which the edges of each cell
  // could not draw: its top in the header cell (it sticks with the header), the rest one element over the body, under
  // the sticky header and key column, so scrolling slides the column under them
  // its place is written to the element, not kept in state: it follows every scroll, and a render of the table per
  // scroll frame would be slow
  const tableRef = useRef<HTMLTableElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = tableRef.current
    const ring = ringRef.current
    if (!element || !ring) return
    const scroller = element.closest<HTMLElement>('[data-way-table-scroll]')
    const measure = () => {
      const header = referenceHeader.current
      if (!header) {
        ring.hidden = true
        return
      }
      const key = header.parentElement?.firstElementChild as HTMLElement | null | undefined
      const top = element.tHead?.offsetHeight ?? 0
      // the part under the sticky key column is cut off: a group's heading row does not cover it
      const hidden = Math.max(
        0,
        (scroller?.scrollLeft ?? 0) + (key?.offsetWidth ?? 0) - header.offsetLeft,
      )
      ring.hidden = false
      ring.style.left = `${header.offsetLeft}px`
      ring.style.width = `${header.offsetWidth}px`
      ring.style.top = `${top}px`
      ring.style.height = `${element.offsetHeight - top}px`
      ring.style.clipPath = hidden > 0 ? `inset(0 0 0 ${hidden}px)` : ''
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    scroller?.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      scroller?.removeEventListener('scroll', measure)
    }
  }, [table.referenceId, referenceIndex])
  const chain = table.chain
  // the previous or the next way of the chain: the arrow buttons and Ctrl+← / Ctrl+→ while the table is shown
  const step = (by: -1 | 1) => {
    const way = chain?.ways[chain.centerIndex + by]
    if (way) onSelect(way.id)
  }
  const onStepKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const by = wayStepOf(event)
    if (by === undefined || !chain?.ways[chain.centerIndex + by]) return
    event.preventDefault()
    event.stopPropagation()
    step(by)
  })
  useEffect(function listenForStepKeys() {
    // captures, so it runs before the shell's keys on `document` (module-tasks use-task-key.ts)
    const listener = (event: globalThis.KeyboardEvent) => onStepKey(event)
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [])
  const referenceId = table.referenceId

  const slots: Slot[] = [{ kind: 'key' }]
  if (chain) slots.push({ kind: 'end', side: 'backward' })
  for (const column of table.columns) slots.push({ kind: 'way', column })
  if (chain) slots.push({ kind: 'end', side: 'forward' })
  const span = slots.length
  const tabbable = active ?? firstCellKey(groups, folded, table.columns)

  function commitCell(column: TableColumn, rowKey: string, value: string | undefined) {
    const annotation =
      value === undefined
        ? m.way_table_clear_annotation({ key: rowKey, way: column.label })
        : m.way_table_edit_annotation({ key: rowKey, way: column.label })
    onApply(cellPlan(column, rowKey, value), annotation)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    const target = event.target
    if (!(target instanceof HTMLTableCellElement) || !target.matches('td[data-cell]')) return
    if (event.key === 'Escape') {
      target.blur()
      return
    }
    const step = STEPS[event.key]
    if (!step) return
    event.preventDefault()
    moveFocus(event.currentTarget, target, step)
  }

  function renderRow(row: Row) {
    const referenceCell: Cell | undefined = row.cells[referenceId]
    const referenceValue = referenceCell?.value
    return (
      <tr key={row.key} data-row-key={row.key} className="group/row">
        {slots.map((slot) => {
          if (slot.kind === 'key') {
            return (
              <th
                key="key"
                scope="row"
                className="sticky left-0 z-10 max-w-28 border-r border-b border-zinc-950/10 bg-white px-2 py-1 text-left align-top font-normal sm:max-w-56 dark:border-white/10 dark:bg-zinc-900"
              >
                <div className="flex items-center gap-1">
                  <span
                    className={`truncate font-mono text-xs/5 ${showChanges && row.removed ? REMOVED_ROW_KEY_CLASS : ''}`}
                    title={
                      showChanges && row.removed
                        ? `${row.key}: ${m.way_table_row_removed()}`
                        : row.key
                    }
                  >
                    {row.key}
                  </span>
                  {showChanges && row.removed ? (
                    <span className="sr-only">{m.way_table_row_removed()}</span>
                  ) : null}
                </div>
              </th>
            )
          }
          if (slot.kind === 'end') {
            return (
              <td
                key={slot.side}
                aria-hidden
                className="border-r border-b border-zinc-950/10 bg-zinc-50 dark:border-white/10 dark:bg-zinc-900/60"
              />
            )
          }
          const column = slot.column
          const cell: Cell = row.cells[column.id] ?? { state: 'empty', dependent: false }
          return (
            <WayTableCell
              key={column.id}
              displayKey={row.key}
              column={column}
              cell={cell}
              referenceValue={referenceValue}
              showChanges={showChanges}
              change={row.changes?.[column.id]}
              options={takeOptions(table.columns, row, column.id, referenceId)}
              suggest={suggest}
              onHighlight={onHighlight}
              tabbable={tabbable === cellKey(row.key, column.id)}
              onActivate={() => setActive(cellKey(row.key, column.id))}
              onCommit={(value) => commitCell(column, row.key, value)}
            />
          )
        })}
      </tr>
    )
  }

  return (
    <div className="relative w-max min-w-full">
      <table
        ref={tableRef}
        className="w-max min-w-full table-fixed border-separate border-spacing-0 text-left"
        onKeyDown={onKeyDown}
      >
        <thead className="sticky top-0 z-20 bg-white dark:bg-zinc-900">
          <tr>
            {slots.map((slot) => {
              if (slot.kind === 'key') {
                return (
                  <th
                    key="key"
                    scope="col"
                    className="sticky top-0 left-0 z-30 w-28 border-r border-b border-zinc-950/10 bg-white px-2 py-1.5 text-left font-normal sm:w-44 dark:border-white/10 dark:bg-zinc-900"
                  >
                    {chain ? (
                      <div className="flex items-center gap-1">
                        <Tooltip
                          label={m.way_table_previous_way()}
                          shortcut={PREVIOUS_WAY_SHORTCUT}
                        >
                          <button
                            type="button"
                            aria-label={m.way_table_previous_way()}
                            aria-keyshortcuts={PREVIOUS_WAY_ARIA_KEYS}
                            disabled={chain.centerIndex === 0}
                            className="rounded-md p-0.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            onClick={() => step(-1)}
                          >
                            <ChevronLeftIcon className="size-4" />
                          </button>
                        </Tooltip>
                        <Tooltip label={m.way_table_next_way()} shortcut={NEXT_WAY_SHORTCUT}>
                          <button
                            type="button"
                            aria-label={m.way_table_next_way()}
                            aria-keyshortcuts={NEXT_WAY_ARIA_KEYS}
                            disabled={chain.centerIndex >= chain.ways.length - 1}
                            className="rounded-md p-0.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            onClick={() => step(1)}
                          >
                            <ChevronRightIcon className="size-4" />
                          </button>
                        </Tooltip>
                      </div>
                    ) : null}
                  </th>
                )
              }
              if (slot.kind === 'end') {
                return (
                  <th
                    key={slot.side}
                    scope="col"
                    className="w-28 border-r border-b border-zinc-950/10 p-2 text-left font-normal sm:w-44 dark:border-white/10"
                  >
                    {chain ? (
                      <WayTableEnd
                        side={slot.side}
                        chain={chain}
                        referenceId={referenceId}
                        graph={graph}
                        limit={limit}
                        choosable={table.mode === 'way'}
                        actions={actions}
                        onHighlight={onHighlight}
                      />
                    ) : null}
                  </th>
                )
              }
              const column = slot.column
              const isReference = column.id === referenceId
              return (
                <th
                  key={column.id}
                  scope="col"
                  ref={isReference ? referenceHeader : undefined}
                  aria-current={isReference ? 'true' : undefined}
                  className="relative w-36 border-r border-b border-zinc-950/10 bg-white px-2 py-1 text-left align-top font-normal sm:w-44 dark:border-white/10 dark:bg-zinc-900"
                >
                  {isReference ? (
                    <span
                      aria-hidden
                      className={`pointer-events-none absolute inset-0 ${REFERENCE_RING_TOP_CLASS}`}
                    />
                  ) : null}
                  <div className="flex min-w-0 items-center gap-1">
                    <WayTableColumnName
                      column={column}
                      isReference={isReference}
                      onSelect={onSelect}
                      onHighlight={onHighlight}
                    />
                    {column.reversed ? (
                      <span
                        className="shrink-0 text-zinc-500 dark:text-zinc-400"
                        title={m.way_table_reversed()}
                      >
                        ⇄
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 text-[10px]/3 text-zinc-500 dark:text-zinc-400">
                    {/* the column's cyan ring shows it; the word is for screen readers */}
                    {isReference ? (
                      <span className="sr-only">{m.way_table_reference()}</span>
                    ) : null}
                    {column.readOnly ? <span>{m.way_table_read_only_short()}</span> : null}
                    <span className="truncate font-mono">{column.id}</span>
                  </div>
                </th>
              )
            })}
          </tr>
        </thead>
        {groups.map((group) => {
          // the keys of no side group come first, with no heading, as in the Tags sheet's sides view
          if (group.id === 'plain') {
            return <tbody key={group.id}>{group.rows.map((row) => renderRow(row))}</tbody>
          }
          const isFolded = folded[group.id] === true
          return (
            <tbody key={group.id}>
              <tr>
                {/* the cell spans the table, so it cannot stick to the left itself: its button does */}
                <th
                  colSpan={span}
                  scope="rowgroup"
                  className="border-b border-zinc-950/10 bg-zinc-100 px-2 py-1 text-left dark:border-white/10 dark:bg-zinc-800"
                >
                  <button
                    type="button"
                    aria-expanded={!isFolded}
                    aria-label={m.way_table_group_toggle({ group: group.id })}
                    className="sticky left-2 flex items-center gap-1 text-xs font-semibold text-zinc-800 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-zinc-100"
                    onClick={() => actions.toggleGroup(group.id)}
                  >
                    {/* the group's key, as the Tags sheet's sides view heads its groups */}
                    <span className="font-mono tracking-wide uppercase">{group.id}</span>
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                      {showChanges
                        ? group.changed > 0
                          ? m.way_table_group_changed({ count: group.changed })
                          : ''
                        : group.differing > 0
                          ? m.way_table_group_differ({ count: group.differing })
                          : ''}
                    </span>
                    <DisclosureChevron open={!isFolded} className="size-3.5" />
                  </button>
                </th>
              </tr>
              {isFolded ? null : group.rows.map((row) => renderRow(row))}
            </tbody>
          )
        })}
      </table>
      {/* above the cells, under the sticky key column (z-10) and the header (z-20); placed by the effect above */}
      <div
        ref={ringRef}
        aria-hidden
        hidden
        className={`pointer-events-none absolute z-[5] ${REFERENCE_RING_BODY_CLASS}`}
      />
    </div>
  )
}
