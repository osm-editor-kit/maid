/**
 * The tags' suggestions: the taginfo answers (or any source of the same shape) turned into the sheet's
 * suggestions, with the filters and the order of iD's raw tag editor (`modules/ui/sections/raw_tag_editor.js`,
 * the key and value fetchers). The taginfo client itself is packages/core/src/taginfo/taginfo.ts.
 */
import type { SheetColumn, SheetRow, SheetSuggestion, Suggest } from '../types.ts'
import { keyOfPattern, presetKeysFor, SIDE_TOKEN } from './tag-sides.ts'
import { rowKey } from './tags.ts'

/** iD's taginfo.js debounces 300 ms; the sheet waits this long before a request (sheet-design.md). */
export const TAG_SUGGEST_DELAY_MS = 300

/** One answer of a source: the value, and its description when there is one (iD's `title`). */
export type TagSuggestion = { value: string; title?: string }

/** Where the tags' suggestions come from. Each call gets the signal; the sheet aborts it on the next keystroke. */
export type TagSuggestSource = {
  keys(query: string, signal: AbortSignal): Promise<readonly TagSuggestion[]>
  values(key: string, query: string, signal: AbortSignal): Promise<readonly TagSuggestion[]>
  /**
   * The values the presets' fields offer for a key, with their labels (`Presets.valueOptions`): shown first, at once,
   * with no request. Absent: none.
   */
  options?: (key: string) => readonly { value: string; label: string }[]
  /** The keys the presets' fields write: the sub keys of a group's new row (subKeySuggestions). Absent: none. */
  fieldKeys?: () => readonly string[]
}

/** iD raw_tag_editor `sort(value, data)`: the items that start with the typed text first, the rest after, both in order. */
export function sortPrefixFirst(
  text: string,
  items: readonly SheetSuggestion[],
): SheetSuggestion[] {
  const same: SheetSuggestion[] = []
  const other: SheetSuggestion[] = []
  for (const item of items) (item.value.startsWith(text) ? same : other).push(item)
  return [...same, ...other]
}

/**
 * Keys: iD's key fetcher. A key that the feature already has (other than the row's own) is left out, and so is
 * a key ending in `_1`, `_2` ... (iD #9422). The key must contain the typed text, ignoring case.
 * iD's `_discardTags` list is not here: Maid has no such list yet.
 */
export function keySuggestions(
  text: string,
  items: readonly SheetSuggestion[],
  usedKeys: ReadonlySet<string>,
): SheetSuggestion[] {
  const typed = text.toLowerCase()
  const kept = items.filter(
    (item) =>
      !usedKeys.has(item.value) &&
      !/_\d$/.test(item.value) &&
      item.value.toLowerCase().includes(typed),
  )
  return sortPrefixFirst(text, kept)
}

/** Values: iD's value fetcher. The value must contain the typed text, ignoring case; prefix first. */
export function valueSuggestions(
  text: string,
  items: readonly SheetSuggestion[],
): SheetSuggestion[] {
  const typed = text.toLowerCase()
  return sortPrefixFirst(
    text,
    items.filter((item) => item.value.toLowerCase().includes(typed)),
  )
}

/** A source's answers as sheet suggestions: the description becomes the hint when it says more than the value. */
export function toSheetSuggestions(items: readonly TagSuggestion[]): SheetSuggestion[] {
  return items.map((item) =>
    item.title !== undefined && item.title !== item.value
      ? { value: item.value, hint: item.title }
      : { value: item.value },
  )
}

/**
 * The tag columns with the source as their suggestions. The key column leaves out the keys of the other rows;
 * the value column asks for the values of the row's key (no key, no request). `rows` is the list the sheet
 * shows: the columns are made again when it changes.
 */
export function withTagSuggestions(
  columns: readonly SheetColumn[],
  source: TagSuggestSource | undefined,
  rows: readonly SheetRow[],
  owners?: ValueOwners,
): SheetColumn[] {
  const keySuggest: Suggest = async (ctx, signal) => {
    if (source === undefined) return []
    // a new row of a group (sides view): its key starts with the group's prefix, the list offers what may follow it
    const prefix = ctx.row.cells[ctx.cell.col]?.prefix
    if (prefix?.includes(SIDE_TOKEN) === true) {
      const used = new Set(rows.map(rowKey))
      return subKeySuggestions(prefix, ctx.text, source, used, signal)
    }
    // a group row's key is a pattern (`cycleway:{side}:width`): taginfo has no such keys
    if (rowKey(ctx.row).includes(SIDE_TOKEN)) return []
    const used = new Set(rows.filter((row) => row.id !== ctx.row.id).map(rowKey))
    const items = await source.keys(ctx.text, signal)
    return keySuggestions(ctx.text, toSheetSuggestions(items), used)
  }
  // The values several features have (a mixed row) come first, then the source's answers (iD: local values
  // only for a mixed key, taginfo after them). Without a source the mixed values are all there is: no delay.
  const valueSuggest: Suggest = async (ctx, signal) => {
    // a group row of the sides view: the values of the side's own key (the value column is the left side)
    const written = rowKey(ctx.row)
    const key = written.includes(SIDE_TOKEN)
      ? keyOfPattern(written, ctx.cell.col === 'right' ? 'right' : 'left')
      : written
    if (key === '') return []
    const mixed = mixedValueSuggestions(ctx.row, ctx.cell.col)
    // a mixed cell nobody typed in: only its values, each with the features that have it (Tobias, 2026-12-01). Typing
    // asks the sources as before.
    if (ctx.text === '' && mixed.length > 0) return withOwners(mixed, key, owners)
    const offered = valueSuggestions(ctx.text, mixed)
    if (source === undefined) return offered
    return uniqueValues([
      ...offered,
      ...(await sourceValueSuggestions(source, key, ctx.text, signal)),
    ])
  }
  const delay = source === undefined ? 0 : TAG_SUGGEST_DELAY_MS
  return columns.map((column) => {
    if (column.id === 'key' && source !== undefined) {
      return { ...column, suggest: keySuggest, suggestDelay: delay }
    }
    if (column.id === 'value' || column.id === 'right') {
      return { ...column, suggest: valueSuggest, suggestDelay: delay }
    }
    return column
  })
}

/**
 * The values a source offers for a key, as the Tags sheet lists them: the presets' values first, then taginfo's, each
 * containing the typed text, prefix first, each value once. The presets' values do not wait long for taginfo: a slow
 * answer is left out this time (its query cache keeps it for the next edit). Also the way table's cells (module-way-table).
 */
export async function sourceValueSuggestions(
  source: TagSuggestSource,
  key: string,
  text: string,
  signal: AbortSignal,
): Promise<SheetSuggestion[]> {
  const fromPresets = valueSuggestions(text, presetSuggestions(key, source))
  const items = await withinTime(source.values(key, text, signal), TAGINFO_WAIT_MS)
  return uniqueValues([...fromPresets, ...valueSuggestions(text, toSheetSuggestions(items))])
}

/**
 * The keys that may follow a group's prefix (`cycleway:{side}:`), without it (`surface`, `width`, `lane`): what the
 * presets' fields write and taginfo knows under the prefix with each side (`cycleway:left:`, `cycleway:right:`,
 * `cycleway:both:`), the side stripped. The fields' keys first, then taginfo's in its order; each once. A key whose
 * pattern a row has already (`used`) is left out, as are keys ending in `_1`, `_2` ... (keySuggestions). The rest must
 * contain the typed text, ignoring case; those that start with it first.
 */
export async function subKeySuggestions(
  prefix: string,
  text: string,
  source: TagSuggestSource,
  used: ReadonlySet<string>,
  signal: AbortSignal,
): Promise<SheetSuggestion[]> {
  const starts = (['left', 'right', 'both'] as const).map((side) =>
    prefix.replace(SIDE_TOKEN, side),
  )
  const restOf = (key: string) => {
    const start = starts.find((each) => key.startsWith(each))
    return start === undefined ? undefined : key.slice(start.length)
  }
  const rests = (keys: readonly string[]) =>
    keys.flatMap((key) => {
      const rest = restOf(key)
      return rest === undefined || rest === '' ? [] : [rest]
    })
  const fromFields = rests(source.fieldKeys?.() ?? [])
  const answers = await Promise.all(
    starts.map((start) => withinTime(source.keys(`${start}${text}`, signal), TAGINFO_WAIT_MS)),
  )
  const fromTaginfo = rests(answers.flat().map((item) => item.value))
  const items = [...new Set([...fromFields, ...fromTaginfo])]
    .filter((rest) => !used.has(`${prefix}${rest}`))
    .map((rest) => ({ value: rest }))
  return keySuggestions(text, items, new Set())
}

/**
 * The distinct values of a mixed cell (the value column, or a side column of the sides view), as suggestions. A missing
 * tag is not a value to suggest.
 */
export function mixedValueSuggestions(row: SheetRow, col = 'value'): SheetSuggestion[] {
  const cell = row.cells[col]?.value
  if (cell?.kind !== 'mixed') return []
  return cell.values.flatMap((entry) => (entry.text === undefined ? [] : [{ value: entry.text }]))
}

/** Who has which value of a key among several selected features: for the value list of a mixed cell */
export type ValueOwners = {
  /** The ids of the features whose value of `key` is `value` */
  idsOf: (key: string, value: string) => readonly string[]
  /** A feature's name for the list */
  name: (id: string) => string
  /** Show these features on the map, or none (`null`) */
  highlight?: (ids: readonly string[] | null) => void
}

/** The mixed values with the names of the features that have each as the hint, and a map highlight while hovered */
export function withOwners(
  mixed: readonly SheetSuggestion[],
  key: string,
  owners: ValueOwners | undefined,
): SheetSuggestion[] {
  if (owners === undefined) return [...mixed]
  return mixed.map((item) => {
    const ids = owners.idsOf(key, item.value)
    // a value the features do not have under this key (the sides view's `:both` split): no owners to name
    if (ids.length === 0) return item
    const highlight = owners.highlight
    return {
      ...item,
      hint: ownersHint(ids.map((id) => owners.name(id))),
      ...(highlight === undefined ? {} : { onHover: (on: boolean) => highlight(on ? ids : null) }),
    }
  })
}

/** The names as one line, a name that repeats once with its count: "Hauptstraße ×3, Weg 12" */
export function ownersHint(names: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts].map(([name, count]) => (count === 1 ? name : `${name} ×${count}`)).join(', ')
}

/** The first of each value: a value both sources give is offered once. */
function uniqueValues(items: readonly SheetSuggestion[]): SheetSuggestion[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    if (seen.has(item.value)) return false
    seen.add(item.value)
    return true
  })
}

/**
 * The presets' values for a key, from the closest key that has any (presetKeysFor: the key, then without its side,
 * then the part after the side), each with its label as the hint. Empty values (a check field's "not set") are left
 * out.
 */
export function presetSuggestions(key: string, source: TagSuggestSource): SheetSuggestion[] {
  if (source.options === undefined) return []
  for (const candidate of presetKeysFor(key)) {
    const options = source.options(candidate).filter((option) => option.value !== '')
    if (options.length === 0) continue
    return options.map((option) =>
      option.label !== '' && option.label !== option.value
        ? { value: option.value, hint: option.label }
        : { value: option.value },
    )
  }
  return []
}

/** How long the value list waits for taginfo before it shows what it has (the presets' values, the mixed values) */
export const TAGINFO_WAIT_MS = 1500

/** The answer, or an empty list when it takes longer than `ms` */
function withinTime<T>(answer: Promise<readonly T[]>, ms: number): Promise<readonly T[]> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve([]), ms)
    void answer.then(
      (items) => {
        clearTimeout(timer)
        resolve(items)
      },
      () => {
        clearTimeout(timer)
        resolve([])
      },
    )
  })
}
