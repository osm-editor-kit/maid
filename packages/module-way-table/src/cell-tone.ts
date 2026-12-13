/**
 * How a cell looks for its state (docs/research/way-table.md, 4.4): the fill and text colour per state, in light and
 * dark mode, and a second cue besides the colour (a mark, a dashed border, or the cyan edges of the reference column). Pure: classes
 * as literal strings, so Tailwind finds them (the module's source is in the shell's @source list).
 */
import type { CellState } from './cell-state.ts'

export type CellTone = {
  /** The fill of the cell's wrapper */
  readonly cell: string
  /** The colour of the value's text */
  readonly text: string
  /** The mark at the top left ('' for none): ≠ different, + added, − missing */
  readonly mark: string
  /** A dashed inset border (missing) */
  readonly dashed: boolean
}

/**
 * The selected way's column looks like the selection on the map (docs/design/map-highlights.md): cyan `#00e5ff`
 * edges, a navy `#0b1f33` fill in dark mode and a light cyan one in light mode. The edges are the cue besides the
 * colour: they frame the column from the header down, on every cell, also on one without a value.
 */
export const REFERENCE_FILL = 'bg-[#00e5ff]/10 dark:bg-[#0b1f33]'
/** The cyan edges of every cell of the reference column */
export const REFERENCE_EDGES_CLASS = 'shadow-[inset_2px_0_0_#00e5ff,inset_-2px_0_0_#00e5ff]'
/** The legend's chip of the selected way: its fill in a cyan ring */
export const REFERENCE_CHIP_CLASS = 'ring-2 ring-inset ring-[#00e5ff]'

const TONES: Readonly<Record<CellState, CellTone>> = {
  reference: {
    cell: REFERENCE_FILL,
    text: 'text-zinc-950 dark:text-white',
    mark: '',
    dashed: false,
  },
  same: { cell: '', text: 'text-zinc-950 dark:text-white', mark: '', dashed: false },
  different: {
    cell: 'bg-amber-100 dark:bg-amber-950/40',
    text: 'text-amber-900 dark:text-amber-200',
    mark: '≠',
    dashed: false,
  },
  added: {
    cell: 'bg-emerald-100 dark:bg-emerald-950/40',
    text: 'text-emerald-900 dark:text-emerald-200',
    mark: '+',
    dashed: false,
  },
  missing: {
    cell: 'bg-red-50 dark:bg-red-950/30',
    text: 'text-red-800 dark:text-red-300',
    mark: '−',
    dashed: true,
  },
  empty: { cell: '', text: 'text-zinc-400 dark:text-zinc-500', mark: '', dashed: false },
}

export function toneOf(state: CellState): CellTone {
  return TONES[state]
}

/** The header of the reference column: the fill of its cells, its cyan edges and a cyan cap on top */
export const REFERENCE_HEADER_CLASS =
  'bg-[#00e5ff]/20 dark:bg-[#0b1f33] shadow-[inset_2px_0_0_#00e5ff,inset_-2px_0_0_#00e5ff,inset_0_3px_0_#00e5ff]'

/** The outline of a cell that a carry or set-on-all would change */
export const PREVIEW_CLASS = 'outline-2 -outline-offset-2 outline-dashed outline-amber-500'

/**
 * The bar at the bottom of a cell changed in this session (against the base data): the yellow of a retagged feature in
 * the map's edits display (G, renderer layers.ts EDIT_COLOUR, iD's visual diff), as a cell edit is a tag change
 */
export const EDITED_BAR_CLASS = 'bg-[#fcde5a]'

/** The legend chips, in the order they are shown */
export const LEGEND_STATES: readonly CellState[] = [
  'reference',
  'different',
  'added',
  'missing',
  'empty',
]

/**
 * How a cell looks with "Highlight changes" on: the colours of the map's edits display (renderer layers.ts EDIT_COLOUR,
 * iD's visual diff): green added, yellow changed, orange removed, each with a mark as the second cue. A cell without a
 * change has no fill, so the changes stand out; the comparison with the selected way is not shown meanwhile.
 */
export type ChangeTone = { readonly cell: string; readonly mark: string }

const CHANGE_TONES: Readonly<Record<'created' | 'modified' | 'deleted', ChangeTone>> = {
  created: { cell: 'bg-[#85ff67]/35 dark:bg-[#85ff67]/15', mark: '+' },
  modified: { cell: 'bg-[#fcde5a]/45 dark:bg-[#fcde5a]/15', mark: '~' },
  deleted: { cell: 'bg-[#ff7e2e]/25 dark:bg-[#ff7e2e]/15', mark: '−' },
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
