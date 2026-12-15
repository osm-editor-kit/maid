/**
 * The colour of "other than": a value that differs or changed, in every diff of the editor (the way table, the tag
 * preview TagDiff, the details of Merge, the Tags sheet of several features). The yellow of a changed tag on the map
 * (renderer layers.ts EDIT_COLOUR `#fcde5a`), so the map and the lists say the same, and apart from the red of a missing
 * or removed tag and the green of an added one (Tobias, 2026-12-15: one colour per meaning). Amber stays for warnings.
 * Classes as literal strings, so Tailwind finds them.
 */
export const DIFFERENT_CELL_CLASS = 'bg-[#fcde5a]/45 dark:bg-[#fcde5a]/15'
/** The text in a cell of `DIFFERENT_CELL_CLASS` */
export const DIFFERENT_TEXT_CLASS = 'text-yellow-900 dark:text-yellow-100'
/** A value that differs, on no fill (a cell of the Tags sheet) */
export const DIFFERENT_TEXT_ON_PLAIN_CLASS = 'text-yellow-700 dark:text-yellow-300'

/** The fill of an added tag (green) and of a removed one (red), beside the yellow of a changed one */
export const ADDED_CELL_CLASS = 'bg-emerald-50 dark:bg-emerald-950/40'
export const REMOVED_CELL_CLASS = 'bg-red-50 dark:bg-red-950/40'
/** The fill of a tag's cell by what an edit did to it */
export const CHANGE_CELL_CLASS = {
  added: ADDED_CELL_CLASS,
  changed: DIFFERENT_CELL_CLASS,
  removed: REMOVED_CELL_CLASS,
} as const
/** The dot of an edited field (ChangeDot): the same three, strong enough for 8 px; the yellow has an edge on light */
export const CHANGE_DOT_CLASS = {
  added: 'bg-emerald-500 dark:bg-emerald-400',
  changed: 'bg-[#fcde5a] inset-ring-1 inset-ring-yellow-600 dark:inset-ring-0',
  removed: 'bg-red-500 dark:bg-red-400',
} as const
