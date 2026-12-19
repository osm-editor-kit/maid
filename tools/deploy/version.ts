/**
 * The version of a build (ADR 0024): `<date>-<hash>` of the commit it is built from, for example
 * `2026-12-19-a1b2c3d`. The date is the commit's own time in Berlin, whatever the clock of the machine that builds
 * (GitHub's runners are on UTC), so one commit always gets one version. Every push to `main` deploys, so every push is
 * a release with its own version; nothing is bumped or committed. `bun run pages-build` hands it to the apps as
 * `VITE_MAID_VERSION` (read by packages/shell/src/version.ts).
 */
import { spawnSync } from 'node:child_process'

/** The time zone of the version's date and of the changelog's days */
export const VERSION_TIME_ZONE = 'Europe/Berlin'

/** `YYYY-MM-DD` of an instant in Berlin time */
export function berlinDate(instant: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VERSION_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

/** The version of a commit from its time (ISO 8601, any offset) and its hash */
export function versionOf(commitTime: string, sha: string) {
  const instant = new Date(commitTime)
  if (Number.isNaN(instant.getTime())) throw new Error(`Not a time: "${commitTime}"`)
  if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error(`Not a commit hash: "${sha}"`)
  return `${berlinDate(instant)}-${sha.slice(0, 7)}`
}

/** The version of the commit checked out in `root` (its committer time, so a merge counts from when it landed) */
export function gitVersion(root: string) {
  const result = spawnSync('git', ['log', '-1', '--format=%cI%n%H'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`git log failed: ${result.stderr}`)
  const [time = '', sha = ''] = result.stdout.trim().split('\n')
  return versionOf(time, sha)
}
