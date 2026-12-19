/**
 * The changelog's entries (ADR 0024): one YAML file per entry in `changelog/`, written by the agent in the commit
 * that makes the change, in English, from the users' view.
 *
 *   date: 2026-12-19            the day the change went live, in Berlin time
 *   kind: added                 added | changed | fixed | maintenance
 *   apps: [maid-parking]        optional: the app folders it concerns; left out, it is in every app
 *   text: >-                    one or two sentences, inline Markdown; optional for maintenance
 *     Parking spaces can be divided into rows and columns.
 *
 * One file per entry, so sessions that work in parallel never conflict, and a squash or rebase keeps them as they are
 * (they name no commit). The page groups them by day and kind (`page.ts`); the maintenance entries of a day become
 * one line.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const KINDS = ['added', 'changed', 'fixed', 'maintenance'] as const
export type Kind = (typeof KINDS)[number]

export type Entry = {
  /** The file name, for messages */
  file: string
  date: string
  kind: Kind
  /** The app folders it concerns; empty: every app */
  apps: string[]
  /** Inline Markdown; empty only for maintenance */
  text: string
}

const KEYS = ['date', 'kind', 'apps', 'text']
const FILE_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.yaml$/

/** A real calendar day as `YYYY-MM-DD` */
function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}

/** One entry from its file, or the reasons it is wrong. `apps` are the app folders that exist. */
export function parseEntry(
  file: string,
  source: string,
  apps: readonly string[],
): { entry?: Entry; errors: string[] } {
  const errors: string[] = []
  const fail = (message: string) => errors.push(`${file}: ${message}`)
  if (!FILE_NAME.test(file)) fail('the name is not <YYYY-MM-DD>-<words-in-kebab-case>.yaml')
  let value: unknown
  try {
    value = Bun.YAML.parse(source)
  } catch (error) {
    fail(`not YAML: ${(error as Error).message}`)
    return { errors }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('is not a mapping of date, kind, apps and text')
    return { errors }
  }
  const record = value as Record<string, unknown>
  for (const key of Object.keys(record)) if (!KEYS.includes(key)) fail(`unknown key "${key}"`)

  const date =
    record.date instanceof Date
      ? record.date.toISOString().slice(0, 10)
      : typeof record.date === 'string'
        ? record.date
        : ''
  if (!isDay(date)) fail(`date "${date}" is not a day as YYYY-MM-DD`)
  else if (!file.startsWith(`${date}-`)) fail(`the name does not start with its date ${date}`)

  const kind = record.kind as Kind
  if (!KINDS.includes(kind)) fail(`kind "${String(record.kind)}" is not one of ${KINDS.join(', ')}`)

  const listed = record.apps ?? []
  const entryApps = Array.isArray(listed) ? listed.map(String) : []
  if (!Array.isArray(listed) || (entryApps.length === 0 && record.apps !== undefined)) {
    fail('apps is a list of app folders; leave it out for every app')
  }
  for (const app of entryApps)
    if (!apps.includes(app)) fail(`apps names "${app}", which is not a folder under apps/`)

  const text = typeof record.text === 'string' ? record.text.trim() : ''
  if (record.text !== undefined && typeof record.text !== 'string') fail('text is not a text')
  if (text === '' && kind !== 'maintenance')
    fail('text is missing (only maintenance may leave it out)')

  if (errors.length > 0) return { errors }
  return { entry: { file, date, kind, apps: entryApps, text }, errors }
}

/** All entries of a folder, newest day first, and the errors of those that are wrong */
export function loadEntries(dir: string, apps: readonly string[]) {
  const entries: Entry[] = []
  const errors: string[] = []
  if (!existsSync(dir)) return { entries, errors }
  for (const file of readdirSync(dir).sort()) {
    if (file === 'README.md') continue
    const parsed = parseEntry(file, readFileSync(join(dir, file), 'utf8'), apps)
    errors.push(...parsed.errors)
    if (parsed.entry) entries.push(parsed.entry)
  }
  entries.sort((a, b) => b.date.localeCompare(a.date) || a.file.localeCompare(b.file))
  return { entries, errors }
}

/** The app folders of the repository: those under apps/ with a maid.config.ts */
export function appFolders(root: string) {
  const dir = join(root, 'apps')
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, 'src', 'maid.config.ts')))
    .sort()
}

/** The line a day's maintenance shows when no entry has a text of its own */
export const MAINTENANCE_LINE = 'Packages updated.'

export type Day = {
  date: string
  /** Added, changed and fixed, in this order, each in file order */
  groups: { kind: Exclude<Kind, 'maintenance'>; entries: Entry[] }[]
  /** The day's maintenance as one line, or none */
  maintenance?: { text: string; apps: string[] }
}

/**
 * The entries by day, newest first, for one app or all (`app`: an entry without apps is in every app). The
 * maintenance entries of a day fold into one line: their texts joined, or `MAINTENANCE_LINE`.
 */
export function daysOf(entries: readonly Entry[], app?: string): Day[] {
  const shown =
    app === undefined ? entries : entries.filter((e) => e.apps.length === 0 || e.apps.includes(app))
  const dates = [...new Set(shown.map((e) => e.date))].sort().reverse()
  return dates.map((date) => {
    const of = shown.filter((e) => e.date === date)
    const groups = (['added', 'changed', 'fixed'] as const)
      .map((kind) => ({ kind, entries: of.filter((e) => e.kind === kind) }))
      .filter((group) => group.entries.length > 0)
    const upkeep = of.filter((e) => e.kind === 'maintenance')
    if (upkeep.length === 0) return { date, groups }
    const texts = [...new Set(upkeep.map((e) => e.text).filter((text) => text !== ''))]
    const apps = upkeep.some((e) => e.apps.length === 0)
      ? []
      : [...new Set(upkeep.flatMap((e) => e.apps))]
    return {
      date,
      groups,
      maintenance: { text: texts.length > 0 ? texts.join(' ') : MAINTENANCE_LINE, apps },
    }
  })
}
