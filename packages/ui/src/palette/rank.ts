/**
 * Which rows the palette shows, and in which order. Pure: the panel gives the entries and the text.
 */
import type { PaletteEntry } from './types.ts'

/** The places of a match, best first. Lower wins. */
const EXACT = 0
const PREFIX = 1
const WORD = 2
const WORDS = 3
const INSIDE = 4
const KEYWORD = 5
const KEYWORD_INSIDE = 6

/** Lower case and without accents, so "flache" finds "Fläche" and "strasse" finds "Straße" */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ß', 'ss').trim()
}

const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** How well a label and its keywords match a folded text, or undefined for no match. Lower is better. */
export function matchRank(
  entry: Pick<PaletteEntry, 'label' | 'keywords' | 'weight'>,
  needle: string,
): number | undefined {
  const weight = entry.weight ?? 0
  const label = fold(entry.label)
  if (label === needle) return EXACT + weight
  if (label.startsWith(needle)) return PREFIX + weight
  const labelWords = wordsOf(label)
  if (labelWords.some((word) => word.startsWith(needle))) return WORD + weight
  const typed = wordsOf(needle)
  if (typed.length === 0) return undefined
  // "line draw", "zo se": every typed word starts a word of the label, in any order
  if (typed.every((part) => labelWords.some((word) => word.startsWith(part)))) {
    return WORDS + weight
  }
  if (label.includes(needle)) return INSIDE + weight
  const keywords = (entry.keywords ?? []).map(fold)
  const keywordWords = [...labelWords, ...keywords.flatMap(wordsOf)]
  if (typed.every((part) => keywordWords.some((word) => word.startsWith(part)))) {
    return KEYWORD + weight
  }
  if (keywords.some((keyword) => keyword.includes(needle))) return KEYWORD_INSIDE + weight
  return undefined
}

/** A heading with its rows */
export type PaletteGroup = { id: string; label: string; entries: PaletteEntry[] }

/** The rows under their headings, the groups and the rows in the order they are met */
function grouped(entries: readonly PaletteEntry[]): PaletteGroup[] {
  const groups = new Map<string, PaletteGroup>()
  for (const entry of entries) {
    const group = groups.get(entry.group.id)
    if (group) group.entries.push(entry)
    else groups.set(entry.group.id, { ...entry.group, entries: [entry] })
  }
  return [...groups.values()]
}

/** What can run comes before what cannot; otherwise the order stays */
const runnableFirst = (entries: readonly PaletteEntry[]) => [
  ...entries.filter((entry) => entry.reason === undefined),
  ...entries.filter((entry) => entry.reason !== undefined),
]

/**
 * The palette's rows for a text.
 *
 * Without a text: the recent entries that can run now, then the rest under its headings, `searchOnly` ones left out
 * (`all` keeps them: inside a scope). With a text: the matches, a group where its best match is, at most `perGroup` each.
 * A recent entry comes first among equal matches.
 */
export function paletteGroups(
  entries: readonly PaletteEntry[],
  text: string,
  options: {
    recents?: readonly string[]
    recentLabel?: string
    all?: boolean
    perGroup?: number
  } = {},
): PaletteGroup[] {
  const { recents = [], recentLabel = '', all = false, perGroup = Infinity } = options
  const needle = fold(text)
  if (needle === '') {
    const listed = all ? entries : entries.filter((entry) => !entry.searchOnly)
    const recent = all
      ? []
      : recents.flatMap((id) => {
          const entry = entries.find((each) => each.id === id)
          return entry && entry.reason === undefined ? [entry] : []
        })
    const rest = grouped(listed.filter((entry) => !recent.includes(entry))).map((group) => ({
      ...group,
      entries: runnableFirst(group.entries),
    }))
    return recent.length > 0
      ? [{ id: 'recent', label: recentLabel, entries: recent }, ...rest]
      : rest
  }
  const recency = (id: string) => {
    const at = recents.indexOf(id)
    return at < 0 ? recents.length : at
  }
  const hits = entries
    .flatMap((entry) => {
      const rank = matchRank(entry, needle)
      return rank === undefined ? [] : [{ entry, rank }]
    })
    // stable: equal matches keep the order of the list
    .sort(
      (a, b) =>
        Number(a.entry.reason !== undefined) - Number(b.entry.reason !== undefined) ||
        a.rank - b.rank ||
        recency(a.entry.id) - recency(b.entry.id),
    )
    .map((hit) => hit.entry)
  return grouped(hits).map((group) => ({ ...group, entries: group.entries.slice(0, perGroup) }))
}
