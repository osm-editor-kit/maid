/**
 * Screenshots of the read-only look and its bubble (docs: the read-only concept), one app and scene at a time:
 * the map at rest, a hover on a read-only way, its bubble after a click, the way opened once ("Einmal bearbeiten"),
 * a node of it dragged, the way locked again after a click elsewhere, and the wireframe. Prints one `ok` line per
 * step that did what it should; exits 1 when a step did not.
 *
 *   bun tools/bench/locked-shots.ts <port> <scene> <zoom> <out-prefix> [extra query]
 *
 * Needs the app's dev server and the mock API (`bun run dev`). Every request outside localhost is blocked.
 */
import { chromium, type Page } from '@playwright/test'
import { getScene } from '../fixtures/scenes'

const [
  port = '5180',
  sceneName = 'small',
  zoomArg = '18',
  prefix = 'reports/locked/golf',
  extra = '',
] = process.argv.slice(2)
const scene = getScene(sceneName)
const zoom = Number(zoomArg)
let failed = 0
const ok = (step: string, pass: boolean, detail = '') => {
  console.log(`${pass ? 'ok' : 'FAIL'} ${step}${detail ? `: ${detail}` : ''}`)
  if (!pass) failed++
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  viewport: { width: 1400, height: 900 },
  deviceScaleFactor: 2,
})
await context.route(
  (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
  (route) => route.abort(),
)
const page = await context.newPage()
page.on('pageerror', (error) => console.log('[pageerror]', error.message))

const open = async (query: string) => {
  await page.goto(
    `http://localhost:${port}/?scene=${sceneName}${extra ? `&${extra}` : ''}${query}#map=${zoom}/${scene.center[1]}/${scene.center[0]}&background=none`,
  )
  await page.waitForFunction(() => window.__bench !== undefined, undefined, { timeout: 30000 })
  await page.evaluate(() => window.__bench.ready())
  await page.evaluate(() => window.__bench.settled())
  await page.waitForTimeout(400)
}
const shot = (name: string) => page.screenshot({ path: `${prefix}-${name}.png` })

/** A read-only way near the middle of the map, a point on its middle segment and one of its inner nodes, on the page */
const findLocked = (page: Page) =>
  page.evaluate(() => {
    const { engine, map } = window.__maid as unknown as {
      engine: {
        data: {
          all(): { ways: { id: string; nodes: string[] }[] }
          node(id: string): { loc: [number, number] } | undefined
        }
        isLockedFeature(id: string): boolean
      }
      map: {
        project(p: [number, number]): { x: number; y: number }
        getCanvas(): HTMLCanvasElement
      }
    }
    const canvas = map.getCanvas()
    const box = canvas.getBoundingClientRect()
    const mid = { x: box.width / 2, y: box.height / 2 }
    let best:
      | { id: string; node: string; x: number; y: number; nx: number; ny: number; d: number }
      | undefined
    for (const way of engine.data.all().ways) {
      if (way.nodes.length < 3 || !engine.isLockedFeature(way.id)) continue
      const i = Math.floor(way.nodes.length / 2)
      const a = engine.data.node(way.nodes[i - 1]!)?.loc
      const b = engine.data.node(way.nodes[i]!)?.loc
      if (!a || !b) continue
      const pa = map.project(a)
      const pb = map.project(b)
      const p = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < 40) continue
      if (p.x < 80 || p.y < 80 || p.x > box.width - 380 || p.y > box.height - 200) continue
      // nothing else under the place: a click there must land on the read-only way alone
      const around = (
        map as unknown as {
          queryRenderedFeatures(
            b: [[number, number], [number, number]],
          ): { properties?: { id?: string } }[]
        }
      ).queryRenderedFeatures([
        [p.x - 6, p.y - 6],
        [p.x + 6, p.y + 6],
      ])
      // (areas may lie under it: a read-only line comes before an editable area, engine.pickWithLocked)
      const others = around.filter(
        (f) => f.properties?.id && !engine.isLockedFeature(f.properties.id),
      )
      if (others.some((f) => (f as { source?: string }).source !== 'osm-areas')) continue
      const d = Math.hypot(p.x - mid.x, p.y - mid.y)
      if (!best || d < best.d)
        best = {
          id: way.id,
          node: way.nodes[i]!,
          x: box.left + p.x,
          y: box.top + p.y,
          nx: box.left + pb.x,
          ny: box.top + pb.y,
          d,
        }
    }
    return best ?? null
  })

// the wireframe first: after the drag below, a new page would ask to restore the edit
await open('&display=wireframe')
await shot('0-wireframe')
await open('')
await shot('1-rest')
const target = await findLocked(page)
ok('a read-only way on the map', target !== null, target?.id)
if (target) {
  await page.mouse.move(target.x, target.y)
  await page.waitForTimeout(250)
  await shot('2-hover')
  const hovered = await page.evaluate(
    () =>
      window.__maid.map.getCanvas().style.cursor ||
      getComputedStyle(window.__maid.map.getCanvasContainer()).cursor,
  )
  ok('the hover gives the help cursor', hovered === 'help', hovered)

  await page.mouse.click(target.x, target.y)
  await page.waitForTimeout(300)
  await shot('3-bubble')
  const bubble = page.locator('[data-locked-bubble]')
  ok('a click opens the bubble', await bubble.isVisible())
  const selected = await page.evaluate(() => window.__maid.engine.selection.length)
  ok('the click selects nothing', selected === 0)

  await bubble.getByRole('button', { name: /Edit this once|Einmal bearbeiten/ }).click()
  await page.waitForTimeout(400)
  await shot('4-edit-once')
  const opened = await page.evaluate(
    (id) => ({
      sel: window.__maid.engine.selection.join(),
      ro: window.__maid.engine.isReadOnly(id),
    }),
    target.id,
  )
  ok(
    '"edit once" selects the way, editable',
    opened.sel === target.id && !opened.ro,
    JSON.stringify(opened),
  )

  const draggable = await page.evaluate((n) => window.__maid.engine.isDraggable(n), target.node)
  ok('its node can be dragged', draggable, target.node)
  // drag a node of the opened way by 40px
  await page.mouse.move(target.nx, target.ny)
  await page.waitForTimeout(300)
  const under = await page.evaluate(
    ({ x, y }) => {
      const map = window.__maid.map
      const b = map.getCanvas().getBoundingClientRect()
      return map
        .queryRenderedFeatures([
          [x - b.left - 4, y - b.top - 4],
          [x - b.left + 4, y - b.top + 4],
        ])
        .map((f) => `${f.layer.id}:${(f.properties as { id?: string }).id ?? ''}`)
        .slice(0, 6)
        .join(' ')
    },
    { x: target.nx, y: target.ny },
  )
  console.log(`under the node: ${under}`)
  await page.mouse.down()
  // a short drag with Alt: free, so it never snaps onto a building next to the road (a refused snap is taken back)
  await page.keyboard.down('Alt')
  await page.mouse.move(target.nx + 8, target.ny + 6, { steps: 4 })
  await page.mouse.move(target.nx + 16, target.ny + 12, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.waitForTimeout(400)
  await shot('5-moved')
  const undo = await page.evaluate(() => window.__maid.engine.undoState())
  ok('a node of the opened way can be dragged', undo.canUndo, undo.undoLabel ?? '')

  // a click on open ground ends the one edit
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await shot('6-locked-again')
  const again = await page.evaluate((id) => window.__maid.engine.isReadOnly(id), target.id)
  ok('deselected, the way is read-only again', again)
}

// the two filter buttons, each on a fresh page (no stored edit to restore)
for (const [button, state] of [
  [/Make .* editable|bearbeitbar machen/, 'editable'],
  [/^Hide |ausblenden/, 'hidden'],
] as const) {
  const fresh = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 2,
  })
  await fresh.route(
    (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) => route.abort(),
  )
  const other = await fresh.newPage()
  await other.goto(
    `http://localhost:${port}/?scene=${sceneName}${extra ? `&${extra}` : ''}#map=${zoom}/${scene.center[1]}/${scene.center[0]}&background=none`,
  )
  await other.waitForFunction(() => window.__bench !== undefined, undefined, { timeout: 30000 })
  await other.evaluate(() => window.__bench.ready())
  await other.evaluate(() => window.__bench.settled())
  await other.waitForTimeout(400)
  const t = await findLocked(other)
  if (!t) {
    ok(`filter button ${state}`, false, 'no read-only way')
    continue
  }
  await other.mouse.click(t.x, t.y)
  await other.waitForTimeout(300)
  const filter = await other.evaluate((id) => {
    const e = window.__maid.engine
    const info = e.entity(id)!
    return e.filters.filterOf(info.tags, info.geometry)?.id ?? ''
  }, t.id)
  await other.locator('[data-locked-bubble]').getByRole('button', { name: button }).click()
  await other.waitForTimeout(500)
  const after = await other.evaluate(
    ({ id, f }) => ({
      param: new URL(location.href).searchParams.get('filters') ?? '',
      ro: window.__maid.engine.isReadOnly(id),
      state: window.__maid.engine.filters.states()[f],
    }),
    { id: t.id, f: filter },
  )
  await other.screenshot({ path: `${prefix}-8-${state}.png` })
  ok(
    `"${state}" sets the filter ${filter} and the URL`,
    after.state === state &&
      // the URL names the state, or leaves the filter out when the state is the app's own default
      (after.param.includes(`${filter}:${state}`) || !after.param.includes(`${filter}:`)),
    JSON.stringify(after),
  )
  await fresh.close()
}

await browser.close()
console.log(`screenshots: ${prefix}-*.png`)
process.exit(failed > 0 ? 1 : 0)
