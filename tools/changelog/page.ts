/**
 * The changelog page `changelog/index.html` of the site (`bun run pages-build`, ADR 0024): the entries by day, newest
 * first, grouped into Added, Changed and Fixed, the day's maintenance as one line. An entry of some apps carries their
 * names; `?app=<folder>` shows one app's entries and those of every app (a small script, so one page serves all
 * links). Static HTML, no request to anyone.
 */
import { escapeHtml } from '../deploy/showcase/page.ts'
import { daysOf, type Entry } from './entries.ts'

const KIND_TITLE = { added: 'Added', changed: 'Changed', fixed: 'Fixed' } as const

/** Inline Markdown of an entry: `code`, **bold**, *emphasis* and [links](https://…); everything else is text */
export function inlineMarkdown(text: string) {
  let html = escapeHtml(text)
  // code spans wait behind placeholders (private-use characters), so the other marks leave their insides alone
  const codes: string[] = []
  html = html.replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(`<code>${code}</code>`)
    return `\uE000${codes.length - 1}\uE001`
  })
  html = html
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  return html.replace(/\uE000(\d+)\uE001/g, (_, index: string) => codes[Number(index)] ?? '')
}

function appLabels(apps: readonly string[], names: Readonly<Record<string, string>>) {
  if (apps.length === 0) return ''
  const labels = apps
    .map((app) => `<span class="app">${escapeHtml(names[app] ?? app)}</span>`)
    .join('')
  return ` <span class="apps">${labels}</span>`
}

function line(text: string, apps: readonly string[], names: Readonly<Record<string, string>>) {
  const data = apps.length > 0 ? ` data-apps="${apps.join(' ')}"` : ''
  return `<li${data}>${inlineMarkdown(text)}${appLabels(apps, names)}</li>`
}

/** Day headings as people read them: "19 December 2026" */
function dayTitle(date: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}

/**
 * The page. `names`: app folder to display name, for the labels and the filter; `home`: the link back (the overview
 * page or the editor); `repository`: `owner/name`, for the link to the entries.
 */
export function changelogPage(
  entries: readonly Entry[],
  names: Readonly<Record<string, string>>,
  home: string,
  repository: string,
) {
  const days = daysOf(entries)
    .map((day) => {
      const groups = day.groups
        .map(
          (group) =>
            `<section class="group"><h3>${KIND_TITLE[group.kind]}</h3><ul>${group.entries
              .map((entry) => line(entry.text, entry.apps, names))
              .join('')}</ul></section>`,
        )
        .join('\n')
      const upkeep = day.maintenance
        ? `<section class="group"><h3>Maintenance</h3><ul>${line(day.maintenance.text, day.maintenance.apps, names)}</ul></section>`
        : ''
      return `<article class="day" id="${day.date}"><h2><a href="#${day.date}">${dayTitle(day.date)}</a></h2>\n${groups}${upkeep}</article>`
    })
    .join('\n')
  const options = Object.entries(names)
    .map(([folder, name]) => `<option value="${escapeHtml(folder)}">${escapeHtml(name)}</option>`)
    .join('')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Maid changelog</title>
<meta name="description" content="What changed in Maid, the MapLibre iD Editor, day by day." />
<style>
${CSS}
</style>
</head>
<body>
<main>
<p class="back"><a href="${escapeHtml(home)}">← Maid</a></p>
<h1>Changelog</h1>
<p class="lead">What changed for mappers, day by day. Every change goes live when it is ready; the version in the account menu (<code>2026-12-19-a1b2c3d</code>) is the day and the commit.</p>
<p class="filter"><label for="app">Show</label> <select id="app" name="app"><option value="">All editors</option>${options}</select></p>
${days || '<p>No entries yet.</p>'}
<p class="source">The entries are in <a href="https://github.com/${repository}/tree/main/changelog">changelog/</a>.</p>
</main>
<script>
${SCRIPT}
</script>
</body>
</html>
`
}

/** `?app=` filters the lines: an entry of some apps shows only for them; days and groups left empty hide */
const SCRIPT = `
const select = document.getElementById('app')
const apply = () => {
  const app = select.value
  for (const item of document.querySelectorAll('li[data-apps]')) {
    item.hidden = app !== '' && !item.dataset.apps.split(' ').includes(app)
  }
  for (const box of document.querySelectorAll('.group, .day')) {
    box.hidden = box.querySelector('li:not([hidden])') === null
  }
}
const wanted = new URLSearchParams(location.search).get('app') || ''
if ([...select.options].some((option) => option.value === wanted)) select.value = wanted
select.addEventListener('change', () => {
  const url = new URL(location.href)
  if (select.value === '') url.searchParams.delete('app')
  else url.searchParams.set('app', select.value)
  history.replaceState(null, '', url)
  apply()
})
apply()
`

const CSS = `
:root { --bg: #fbfbf7; --text: #1e2318; --muted: #5d6455; --line: #e2e4da; --accent: #4f7a1f; --soft: #e6ebbf; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg: #15180f; --text: #e9ecdf; --muted: #a4ab98; --line: #2c3123; --accent: #a6d36b; --soft: #2c3a1b; } }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 46rem; margin: 0 auto; padding: 2rem 1.2rem 4rem; }
a { color: var(--accent); text-underline-offset: 2px; }
h1 { font-size: 2rem; margin: 0.4rem 0 0.4rem; }
.lead, .source, .back { color: var(--muted); }
.filter { margin: 1.2rem 0 2rem; }
select { font: inherit; padding: 0.2rem 0.4rem; }
.day { border-top: 1px solid var(--line); padding-top: 1rem; margin-top: 1.6rem; }
.day h2 { font-size: 1.25rem; margin: 0 0 0.6rem; }
.day h2 a { color: var(--text); text-decoration: none; }
.group h3 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); margin: 0.8rem 0 0.3rem; }
ul { margin: 0; padding-left: 1.2rem; }
li { margin: 0.3rem 0; }
code { font-size: 0.9em; background: var(--soft); padding: 0 0.25em; border-radius: 3px; }
.app { display: inline-block; font-size: 0.75rem; background: var(--soft); border-radius: 999px; padding: 0 0.5rem; margin-left: 0.3rem; white-space: nowrap; }
[hidden] { display: none !important; }
`
