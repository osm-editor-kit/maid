/**
 * The pre-push check: `bun run check-ci` on each commit about to be pushed, in a fresh worktree of that commit, as CI
 * runs it. A fresh worktree because the checkout itself can pass where CI fails: uncommitted files (also those of other
 * sessions in the same checkout) and packages left in node_modules by an older install (2026-12-02: a stale
 * `node_modules/maplibre-gl` at the root typed `window.__maid.map` locally, CI saw `any` and failed eight times).
 *
 *   bun run pre-push            the commit HEAD points at
 *   .githooks/pre-push          git hands it the refs being pushed on stdin (core.hooksPath, set by `prepare`)
 *
 * Writes the log of each run to reports/pre-push.log, prints where, exits 1 when a check fails. `git push --no-verify`
 * skips it.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ZERO = /^0+$/

function git(...args: string[]): string {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout.trim()
}

/** The commits being pushed: from git's stdin in the hook (`<local ref> <sha> <remote ref> <sha>` per line), else HEAD */
async function pushedCommits(): Promise<string[]> {
  if (process.stdin.isTTY || process.argv[2] !== '--hook') return [git('rev-parse', 'HEAD')]
  const input = await Bun.stdin.text()
  const shas = input
    .split('\n')
    .map((line) => line.split(' ')[1])
    .filter((sha): sha is string => sha !== undefined && sha !== '' && !ZERO.test(sha))
  return [...new Set(shas)]
}

function run(command: string, args: string[], cwd: string): { ok: boolean; output: string } {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` }
}

const root = git('rev-parse', '--show-toplevel')
const logPath = join(root, 'reports', 'pre-push.log')
mkdirSync(join(root, 'reports'), { recursive: true })
let log = ''
let failed = false

for (const sha of await pushedCommits()) {
  const short = sha.slice(0, 8)
  const dir = mkdtempSync(join(tmpdir(), 'maid-pre-push-'))
  const tree = join(dir, 'tree')
  console.log(`pre-push: bun run check-ci on ${short} in a fresh worktree …`)
  try {
    git('worktree', 'add', '--detach', '--quiet', tree, sha)
    const install = run('bun', ['install', '--frozen-lockfile'], tree)
    const check = install.ok ? run('bun', ['run', 'check-ci'], tree) : install
    log += `== ${short}\n${install.output}\n${install.ok ? check.output : ''}\n`
    if (!check.ok) {
      failed = true
      const errors = check.output
        .split('\n')
        .filter((line) => /error TS|\(fail\)|Exited with code|^error:|\| error:/.test(line))
        .slice(0, 20)
      console.error(`pre-push: ${short} fails check-ci:\n${errors.join('\n')}`)
    } else console.log(`pre-push: ${short} ok`)
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', tree])
    rmSync(dir, { recursive: true, force: true })
  }
}

writeFileSync(logPath, log)
console.log(`pre-push: log in ${logPath}`)
if (failed) {
  console.error(
    'pre-push: not pushed. Fix the errors above (or push with --no-verify to skip the check).',
  )
  process.exit(1)
}
