/**
 * Checks the changelog's entries (`changelog/*.yaml`, ADR 0024) and writes them as a file to read without a browser:
 *
 *   bun run changelog
 *
 * Writes reports/changelog.json (the days as the page shows them) and reports/changelog.md, prints where, exits 1
 * when an entry is wrong. The same check runs in `bun run check` (tools/changelog/entries.test.ts); the page itself is
 * made by `bun run pages-build`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appFolders, daysOf, loadEntries } from './entries.ts'

const ROOT = join(import.meta.dir, '../..')

/** The days as Markdown, newest first */
export function markdownOf(days: ReturnType<typeof daysOf>) {
  const lines = ['# Maid changelog', '']
  const titles = { added: 'Added', changed: 'Changed', fixed: 'Fixed' }
  for (const day of days) {
    lines.push(`## ${day.date}`, '')
    for (const group of day.groups) {
      lines.push(`### ${titles[group.kind]}`, '')
      for (const entry of group.entries) {
        lines.push(`- ${entry.text}${entry.apps.length > 0 ? ` (${entry.apps.join(', ')})` : ''}`)
      }
      lines.push('')
    }
    if (day.maintenance) lines.push('### Maintenance', '', `- ${day.maintenance.text}`, '')
  }
  return lines.join('\n')
}

if (import.meta.main) {
  const { entries, errors } = loadEntries(join(ROOT, 'changelog'), appFolders(ROOT))
  const days = daysOf(entries)
  mkdirSync(join(ROOT, 'reports'), { recursive: true })
  const json = join(ROOT, 'reports', 'changelog.json')
  const md = join(ROOT, 'reports', 'changelog.md')
  writeFileSync(json, `${JSON.stringify({ errors, days }, null, 2)}\n`)
  writeFileSync(md, markdownOf(days))
  for (const error of errors) console.error(`✗ ${error}`)
  console.log(`${entries.length} entries on ${days.length} days. Wrote ${json} and ${md}`)
  if (errors.length > 0) process.exit(1)
}
