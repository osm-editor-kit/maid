import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import {
  appFolders,
  daysOf,
  loadEntries,
  MAINTENANCE_LINE,
  parseEntry,
  type Entry,
} from './entries.ts'
import { isGap, START } from './gaps.ts'
import { changelogPage, inlineMarkdown } from './page.ts'

const ROOT = join(import.meta.dir, '../..')
const APPS = ['maid', 'maid-parking', 'maid-golf']

const entry = (over: Partial<Entry>): Entry => ({
  file: 'x.yaml',
  date: '2026-12-19',
  kind: 'added',
  apps: [],
  text: 'Something new.',
  ...over,
})

describe('the changelog of this repository', () => {
  it('has only entries that are right', () => {
    const { entries, errors } = loadEntries(join(ROOT, 'changelog'), appFolders(ROOT))
    expect(errors).toEqual([])
    expect(entries.length).toBeGreaterThan(0)
  })
})

describe('parseEntry', () => {
  it('reads an entry', () => {
    const { entry: read, errors } = parseEntry(
      '2026-12-19-parking-rows.yaml',
      'date: 2026-12-19\nkind: added\napps: [maid-parking]\ntext: >-\n  Parking spaces can be divided into rows.\n',
      APPS,
    )
    expect(errors).toEqual([])
    expect(read).toEqual({
      file: '2026-12-19-parking-rows.yaml',
      date: '2026-12-19',
      kind: 'added',
      apps: ['maid-parking'],
      text: 'Parking spaces can be divided into rows.',
    })
  })

  it('lets maintenance go without a text', () => {
    expect(
      parseEntry('2026-12-19-packages.yaml', 'date: 2026-12-19\nkind: maintenance\n', APPS).errors,
    ).toEqual([])
  })

  it('says what is wrong', () => {
    const { errors } = parseEntry(
      '2026-12-18-x.yaml',
      'date: 2026-12-19\nkind: new\napps: [maid-boats]\nversion: 2\n',
      APPS,
    )
    expect(errors).toEqual([
      '2026-12-18-x.yaml: unknown key "version"',
      '2026-12-18-x.yaml: the name does not start with its date 2026-12-19',
      '2026-12-18-x.yaml: kind "new" is not one of added, changed, fixed, maintenance',
      '2026-12-18-x.yaml: apps names "maid-boats", which is not a folder under apps/',
      '2026-12-18-x.yaml: text is missing (only maintenance may leave it out)',
    ])
    expect(
      parseEntry('2026-02-30-x.yaml', 'date: 2026-02-30\nkind: fixed\ntext: a\n', APPS).errors,
    ).toEqual(['2026-02-30-x.yaml: date "2026-02-30" is not a day as YYYY-MM-DD'])
    expect(
      parseEntry('Notes.yaml', 'date: 2026-12-19\nkind: fixed\ntext: a\n', APPS).errors[0],
    ).toContain('the name is not')
  })
})

describe('daysOf', () => {
  const entries = [
    entry({ file: 'a', date: '2026-12-18', kind: 'fixed', text: 'Saving works again.' }),
    entry({ file: 'b', kind: 'changed', apps: ['maid-parking'], text: 'Parking rows are wider.' }),
    entry({ file: 'c', kind: 'added', text: 'A changelog.' }),
    entry({ file: 'd', kind: 'maintenance', text: '' }),
    entry({ file: 'e', kind: 'maintenance', apps: ['maid-golf'], text: '' }),
  ]

  it('groups by day, newest first, and folds the maintenance into one line', () => {
    const days = daysOf(entries)
    expect(days.map((day) => day.date)).toEqual(['2026-12-19', '2026-12-18'])
    expect(days[0]?.groups.map((group) => group.kind)).toEqual(['added', 'changed'])
    expect(days[0]?.maintenance).toEqual({ text: MAINTENANCE_LINE, apps: [] })
    expect(days[1]?.maintenance).toBeUndefined()
  })

  it('shows one app its own entries and those of every app', () => {
    const golf = daysOf(entries, 'maid-golf')
    expect(golf[0]?.groups.flatMap((group) => group.entries.map((e) => e.file))).toEqual(['c'])
    expect(golf[0]?.maintenance?.text).toBe(MAINTENANCE_LINE)
  })
})

describe('the page', () => {
  it('renders inline Markdown and nothing else', () => {
    expect(
      inlineMarkdown('Set `maxspeed=30` **now**, see [the wiki](https://wiki.example/x) <b>'),
    ).toBe(
      'Set <code>maxspeed=30</code> <strong>now</strong>, see <a href="https://wiki.example/x">the wiki</a> &lt;b&gt;',
    )
    expect(inlineMarkdown('`*not emphasis*`')).toBe('<code>*not emphasis*</code>')
  })

  it('names the apps of an entry and lets the script filter by them', () => {
    const html = changelogPage(
      [entry({ apps: ['maid-parking'], text: 'Rows.' })],
      { 'maid-parking': 'Maid Parking' },
      '../',
      'osm-editor-kit/maid',
    )
    expect(html).toContain(
      '<li data-apps="maid-parking">Rows. <span class="apps"><span class="app">Maid Parking</span></span></li>',
    )
    expect(html).toContain('<option value="maid-parking">Maid Parking</option>')
    expect(html).toContain('id="2026-12-19"')
  })
})

describe('isGap', () => {
  const commit = {
    sha: 'abc',
    date: START,
    subject: 'Map: wider lines',
    body: '',
    files: ['packages/x.ts'],
  }

  it('asks an entry of a change users notice', () => {
    expect(isGap(commit)).toBe(true)
  })

  it('is content with an entry, "No changelog", a quiet topic or an older commit', () => {
    expect(isGap({ ...commit, files: ['changelog/2026-12-20-lines.yaml'] })).toBe(false)
    expect(isGap({ ...commit, body: 'Only the order of the code.\n\nNo changelog\n' })).toBe(false)
    expect(isGap({ ...commit, subject: 'Docs: the lines' })).toBe(false)
    expect(isGap({ ...commit, subject: 'chore(deps): bump x' })).toBe(false)
    expect(isGap({ ...commit, date: '2026-12-19' })).toBe(false)
  })
})
