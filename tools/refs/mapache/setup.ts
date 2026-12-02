/**
 * Clone Mapache (oxcar/mapache) at the pinned commit into .reference/mapache (git-ignored).
 *
 *   bun tools/refs/mapache/setup.ts
 *
 * Source only, no build: Mapache is read for comparison (docs/research/mapache-comparison.md)
 * and tracked in docs/upstream/sync/mapache.json, not served or benchmarked. The checkout is
 * read-only (AGENTS.md, references). Network: GitHub only.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import pin from './pin.json'

const root = resolve(import.meta.dir, '../../..')
const dir = join(root, pin.dir)

async function run(cmd: string[], cwd: string) {
  console.log(`$ ${cmd.join(' ')}  (in ${cwd})`)
  const code = await Bun.spawn(cmd, { cwd, stdout: 'inherit', stderr: 'inherit' }).exited
  if (code !== 0) throw new Error(`${cmd.join(' ')} failed with exit code ${code}`)
}

async function out(cmd: string[], cwd: string) {
  const proc = Bun.spawn(cmd, { cwd, stdout: 'pipe', stderr: 'ignore' })
  const text = await new Response(proc.stdout).text()
  return (await proc.exited) === 0 ? text.trim() : ''
}

if (!existsSync(join(dir, '.git'))) {
  mkdirSync(join(root, '.reference'), { recursive: true })
  await run(['git', 'clone', '--no-checkout', pin.repo, dir], root)
}
// A fresh --no-checkout clone is at the pin with no files yet, so also look for its README.
if (
  (await out(['git', 'rev-parse', 'HEAD'], dir)) === pin.commit &&
  existsSync(join(dir, 'README.md'))
) {
  console.log(`mapache: already at ${pin.commit} in ${dir}`)
  process.exit(0)
}
if ((await out(['git', 'cat-file', '-t', pin.commit], dir)) !== 'commit') {
  await run(['git', 'fetch', 'origin', pin.commit], dir)
}
await run(['git', 'checkout', '--force', '--detach', pin.commit], dir)
const head = await out(['git', 'rev-parse', 'HEAD'], dir)
if (head !== pin.commit) throw new Error(`mapache: HEAD is ${head}, expected ${pin.commit}`)
console.log(`mapache: ${pin.commit} in ${dir}`)
