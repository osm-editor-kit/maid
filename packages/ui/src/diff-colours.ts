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
