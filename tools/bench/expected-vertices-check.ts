/**
 * Check of the expected vertices in the type picker (the schema's `related.expectedVertices`, ADR 0018): a corner of
 * a house (`building=house`, which expects `entrance`) is selected; its type picker lists "Expected here" with
 * Entrance / Exit as the first suggestion, which is the active row, and a search for "e" lists it first. A
 * standalone point gets no such group.
 *
 *   bun tools/bench/expected-vertices-check.ts [scene] [--app maid|bicycle|parking]
 *
 * Needs `bun run dev`. The small scene has houses in view.
 */
import { runCheck } from './check-page'

/** A click on the inspector head's icon, which opens the type picker */
const HEAD_ICON = { x: 24, y: 24 }

const sceneName = process.argv[2] ?? 'small'

const failed = await runCheck(sceneName, async ({ page, report, settle }) => {
  const changeType = page.locator('[aria-description="Change the feature type"]')
  const picker = () => page.getByRole('dialog', { name: 'Change the feature type', exact: true })
  const search = () => page.getByRole('combobox', { name: 'Search feature types', exact: true })
  const expectedGroup = () => picker().getByRole('group', { name: 'Expected here', exact: true })

  const select = async (id: string) => {
    await page.evaluate((id) => {
      const url = new URL(location.href)
      url.searchParams.set('id', id)
      history.pushState(null, '', url)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, id)
    await settle()
  }

  // an untagged corner of a house in view, on that house only; and a standalone point in view
  const found = await page.evaluate(() => {
    const { map, engine } = window.__maid
    const box = map.getCanvas().getBoundingClientRect()
    const inView = (loc: [number, number] | undefined) => {
      if (!loc) return false
      const p = map.project(loc)
      return p.x > 80 && p.y > 80 && p.x < box.width - 80 && p.y < box.height - 80
    }
    let vertex: string | undefined
    let point: string | undefined
    for (const f of map.queryRenderedFeatures()) {
      const id = String(f.id ?? '')
      if (!vertex && id.startsWith('w') && engine.data.way(id)?.tags.building === 'house') {
        for (const nodeId of engine.data.way(id)?.nodes ?? []) {
          const node = engine.data.node(nodeId)
          const ways = new Set(engine.data.nodeWays.get(nodeId) ?? [])
          if (node && Object.keys(node.tags).length === 0 && ways.size === 1 && inView(node.loc)) {
            vertex = nodeId
            break
          }
        }
      }
      if (!point && id.startsWith('n') && f.source.includes('points')) {
        const loc = engine.data.node(id)?.loc
        if ((engine.data.nodeUses.get(id) ?? 0) === 0 && inView(loc)) point = id
      }
      if (vertex && point) break
    }
    return { vertex, point }
  })
  report(
    'the scene has a house corner and a standalone point in view',
    [true, true],
    [found.vertex !== undefined, found.point !== undefined],
  )
  if (!found.vertex || !found.point) return

  // --- the house corner: "Expected here" lists Entrance / Exit, and it is the active row ---
  await select(found.vertex)
  report(
    'the engine knows the house as the parent of the vertex',
    ['building/house'],
    await page.evaluate(
      (id) => window.__maid.engine.entity(id)?.parentPresets?.map((preset) => preset.id),
      found.vertex,
    ),
  )
  await changeType.click({ position: HEAD_ICON })
  await settle()
  report('the picker has the group "Expected here"', 1, await expectedGroup().count())
  report(
    'its first row is Entrance / Exit',
    'Entrance / Exit',
    ((await expectedGroup().getByRole('option').first().textContent()) ?? '')
      .trim()
      .split('entrance=')[0],
  )
  const activeId = await search().getAttribute('aria-activedescendant')
  report(
    'Entrance / Exit is the active row, so Enter takes it',
    true,
    activeId !== null &&
      ((await page.locator(`[id="${activeId}"]`).textContent()) ?? '').includes('Entrance / Exit'),
  )

  // --- a search lifts it to the top ---
  await search().fill('e')
  await settle()
  report(
    'a search for "e" lists Entrance / Exit first',
    true,
    ((await picker().getByRole('option').first().textContent()) ?? '').includes('Entrance / Exit'),
  )
  await page.keyboard.press('Escape')
  await settle()

  // --- a standalone point: no group ---
  await select(found.point)
  await changeType.click({ position: HEAD_ICON })
  await settle()
  report('a standalone point has no "Expected here" group', 0, await expectedGroup().count())
})

process.exit(failed ? 1 : 0)
