/**
 * Clone OSM Simple 3D Editor (FelisPimeja/osm-simple3d-editor) at the pinned commit into .reference/simple3d (git-ignored).
 *
 *   bun tools/refs/simple3d/setup.ts
 *
 * Source only, no build: the editor is read for comparison (docs/research/simple3d-editor-comparison.md)
 * and tracked in docs/upstream/sync/simple3d.json, not served or benchmarked. The checkout is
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
  console.log(`simple3d: already at ${pin.commit} in ${dir}`)
  process.exit(0)
}
if ((await out(['git', 'cat-file', '-t', pin.commit], dir)) !== 'commit') {
  await run(['git', 'fetch', 'origin', pin.commit], dir)
}
await run(['git', 'checkout', '--force', '--detach', pin.commit], dir)
const head = await out(['git', 'rev-parse', 'HEAD'], dir)
if (head !== pin.commit) throw new Error(`simple3d: HEAD is ${head}, expected ${pin.commit}`)
console.log(`simple3d: ${pin.commit} in ${dir}`)
