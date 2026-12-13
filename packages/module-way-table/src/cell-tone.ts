/**
 * How a cell looks for its state (docs/research/way-table.md, 4.4): the fill and text colour per state, in light and
 * dark mode, and a second cue besides the colour (a mark; the reference column has its cyan ring). Pure: classes
 * as literal strings, so Tailwind finds them (the module's source is in the shell's @source list).
 */
import type { CellState } from './cell-state.ts'

export type CellTone = {
  /** The fill of the cell's wrapper */
  readonly cell: string
  /** The colour of the value's text */
  readonly text: string
  /** The mark at the top left ('' for none): ≠ different, − missing */
  readonly mark: string
}

/**
 * The selected way's column looks like the selection on the map (docs/design/map-highlights.md): a cyan `#00e5ff` ring
 * with round corners around the whole column, drawn over the table (WayTableGrid) in two parts: its top in the header
 * cell, the rest over the body. No fill: blue is the selection's colour only, and the cells keep the fill of their
 * state.
 */
export const REFERENCE_RING_TOP_CLASS = 'rounded-t-md border-2 border-b-0 border-[#00e5ff]'
export const REFERENCE_RING_BODY_CLASS = 'rounded-b-md border-2 border-t-0 border-[#00e5ff]'

/**
 * The colour of a value that differs from the selected way: the yellow of a changed tag on the map (renderer layers.ts
 * EDIT_COLOUR `#fcde5a`), so "other than" looks the same in every diff, and apart from the red of a missing tag.
 */
export const DIFFERENT_CELL_CLASS = 'bg-[#fcde5a]/45 dark:bg-[#fcde5a]/15'
export const DIFFERENT_TEXT_CLASS = 'text-yellow-900 dark:text-yellow-100'

const TONES: Readonly<Record<CellState, CellTone>> = {
  reference: { cell: '', text: 'text-zinc-950 dark:text-white', mark: '' },
  same: { cell: '', text: 'text-zinc-950 dark:text-white', mark: '' },
  different: { cell: DIFFERENT_CELL_CLASS, text: DIFFERENT_TEXT_CLASS, mark: '≠' },
  // a value only this way has: no highlight, the "—" of the other cells shows it (Tobias, 2026-12-13)
  added: { cell: '', text: 'text-zinc-950 dark:text-white', mark: '' },
  missing: {
    cell: 'bg-red-50 dark:bg-red-950/30',
    text: 'text-red-800 dark:text-red-300',
    mark: '−',
  },
  empty: { cell: '', text: 'text-zinc-400 dark:text-zinc-500', mark: '' },
}

export function toneOf(state: CellState): CellTone {
  return TONES[state]
}

/** The legend chips, in the order they are shown */
export const LEGEND_STATES: readonly CellState[] = ['different', 'missing', 'empty']

/**
 * How a cell looks with "Highlight changes" on: the colours of the map's edits display (renderer layers.ts EDIT_COLOUR,
 * iD's visual diff): green added, yellow changed, orange removed. No marks: the value shows the change (struck
 * through, before → after). A cell without a change has no fill, so the changes stand out; the comparison with the
 * selected way is not shown meanwhile.
 */
export type ChangeTone = { readonly cell: string }

const CHANGE_TONES: Readonly<Record<'created' | 'modified' | 'deleted', ChangeTone>> = {
  created: { cell: 'bg-[#85ff67]/35 dark:bg-[#85ff67]/15' },
  modified: { cell: DIFFERENT_CELL_CLASS },
  deleted: { cell: 'bg-[#ff7e2e]/25 dark:bg-[#ff7e2e]/15' },
}

export function changeToneOf(kind: 'created' | 'modified' | 'deleted'): ChangeTone {
  return CHANGE_TONES[kind]
}

/** The value before a change: struck through */
export const BEFORE_CLASS = 'text-red-800 line-through decoration-red-700/70 dark:text-red-300'
/** The value after a change */
export const AFTER_CLASS = 'font-medium text-emerald-900 dark:text-emerald-200'
/** The key of a row that shows a removed tag */
export const REMOVED_ROW_KEY_CLASS = 'text-red-800 line-through dark:text-red-300'
