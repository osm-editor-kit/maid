/**
 * Commits that should have brought a changelog entry and did not (ADR 0024). The agent that pushes `main` runs it
 * before the push and writes the missing entries, or adds the line `No changelog` to a commit that users do not
 * notice:
 *
 *   bun run changelog-gaps [range]     default origin/main..HEAD
 *
 * A commit needs an entry unless it adds or changes a file in `changelog/`, its body has a line `No changelog`, its
 * topic (the subject before the colon) is one of `QUIET_TOPICS`, or it is older than `START`. Merge commits are
 * skipped. Writes reports/changelog-gaps.json, prints where and the commits, exits 1 when there are any.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '../..')

/** The day the changelog started: older commits are summarised by the first entries */
export const START = '2026-12-20'

/** Topics of work users do not see: docs, research, tooling, tests, the build-out plan */
export const QUIET_TOPICS = [
  'Benchmark',
  'Bench',
  'Changelog',
  'Checks',
  'CI',
  'Dependencies',
  'Deploy',
  'Dev',
  'Docs',
  'Fixtures',
  'Mock API',
  'Plan',
  'Refs',
  'Report',
  'Research',
  'Review',
  'Steps',
  'Tests',
  'Tools',
  'Upstream',
]

export type Commit = { sha: string; date: string; subject: string; body: string; files: string[] }

/** Whether a commit needs an entry it does not have */
export function isGap(commit: Commit) {
  if (commit.date < START) return false
  if (commit.files.some((file) => file.startsWith('changelog/'))) return false
  if (/^no changelog\.?\s*$/im.test(commit.body)) return false
  const topic = /^([^:]+):/.exec(commit.subject)?.[1]?.trim() ?? ''
  if (
    /^chore\b/i.test(topic) ||
    QUIET_TOPICS.some((quiet) => quiet.toLowerCase() === topic.toLowerCase())
  )
    return false
  return true
}

const SEP = '\u001e'

function commitsOf(range: string): Commit[] {
  const result = spawnSync(
    'git',
    ['log', '--no-merges', `--format=${SEP}%H%x00%aI%x00%s%x00%b%x00`, '--name-only', range],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  if (result.status !== 0) throw new Error(`git log ${range} failed: ${result.stderr}`)
  return result.stdout
    .split(SEP)
    .filter((chunk) => chunk.trim() !== '')
    .map((chunk) => {
      const [sha = '', date = '', subject = '', body = '', rest = ''] = chunk.split('\u0000')
      return {
        sha,
        date: date.slice(0, 10),
        subject,
        body,
        files: rest
          .split('\n')
          .map((file) => file.trim())
          .filter((file) => file !== ''),
      }
    })
}

if (import.meta.main) {
  const range = process.argv[2] ?? 'origin/main..HEAD'
  const gaps = commitsOf(range).filter(isGap)
  mkdirSync(join(ROOT, 'reports'), { recursive: true })
  const out = join(ROOT, 'reports', 'changelog-gaps.json')
  writeFileSync(
    out,
    `${JSON.stringify({ range, gaps: gaps.map(({ sha, date, subject }) => ({ sha, date, subject })) }, null, 2)}\n`,
  )
  for (const gap of gaps) console.log(`✗ ${gap.sha.slice(0, 8)} ${gap.subject}`)
  console.log(
    gaps.length === 0
      ? `No commit in ${range} misses a changelog entry. Wrote ${out}`
      : `${gaps.length} commits in ${range} have no changelog entry: add one in changelog/, or "No changelog" to the commit body. Wrote ${out}`,
  )
  if (gaps.length > 0) process.exit(1)
}
