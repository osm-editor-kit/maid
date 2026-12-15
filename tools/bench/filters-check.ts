/**
 * Filters check for Maid: hides buildings, makes them read-only, resets, and starts once with a
 * filter in the URL. Then the untagged way of a boundary relation with the boundaries filter. Checks what the map has in its sources and that a read-only feature
 * refuses edits.
 *
 *   bun tools/bench/filters-check.ts [scene]
 */
import type { FilterState } from '../../packages/filters/src/index'
import { pickBuildingAndRoad, runDelete } from './check-helpers'
import { runCheck, type Check } from './check-page'

const sceneName = process.argv[2] ?? 'small'

const setFilter = (page: Check['page'], id: string, state: FilterState) =>
  page.evaluate(
    ({ id, state }: { id: string; state: FilterState }) => {
      const { engine } = window.__maid
      engine.setFilters(engine.filters.with(id, state))
    },
    { id, state },
  )

let failed = await runCheck(sceneName, async ({ page, report, settle, drawnIn }) => {
  const { building, road } = await pickBuildingAndRoad(page)
  if (!building || !road) {
    report('find a building and a residential road', 'both drawn', { building, road })
    return
  }
  const read = async () => {
    await settle()
    const drawn = await drawnIn([building, road])
    const state = await page.evaluate(
      ({ building }) => {
        const { engine } = window.__maid
        return {
          readOnly: engine.isReadOnly(building),
          hidden: engine.hiddenCounts().buildings ?? 0,
          param: engine.filters.toParam(),
        }
      },
      { building },
    )
    return { building: drawn[building], road: drawn[road], ...state }
  }
  const start = await read()
  report(
    'start: both drawn, nothing hidden or read-only',
    [['areas'], ['lines'], false, 0, ''],
    Object.values(start),
  )

  await setFilter(page, 'buildings', 'hidden')
  let now = await read()
  report(
    'hide buildings: the building has no feature, the road stays',
    [[], ['lines'], 'buildings:hidden'],
    [now.building, now.road, now.param],
  )
  report('hide buildings: they are counted', true, now.hidden > 0)

  await setFilter(page, 'buildings', 'readonly')
  now = await read()
  report(
    'read-only buildings: drawn again and marked',
    [['areas'], true, 0, 'buildings:readonly'],
    [now.building, now.readOnly, now.hidden, now.param],
  )
  /** Clicks the middle of a way's first segment and returns what is selected then */
  async function clickOutline(id: string) {
    const point = await page.evaluate((wayId) => {
      const { map, engine } = window.__maid
      engine.setSelected(null)
      const way = engine.data.way(wayId)!
      const a = engine.data.node(way.nodes[0]!)!.loc as [number, number]
      const b = engine.data.node(way.nodes[1]!)!.loc as [number, number]
      map.jumpTo({ center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], zoom: 19 })
      return map.project([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    }, id)
    await settle()
    const box = await page.locator('.maplibregl-canvas').boundingBox()
    await page.mouse.click(box!.x + point.x, box!.y + point.y)
    await settle()
    return page.evaluate(() => window.__maid.engine.selected() as string[])
  }

  // a read-only feature is context: drawn faint (`ro`) and passed by a click, which selects nothing there (Tobias,
  // 2026-11-12); a link or a search still selects it, below
  const faint = await page.evaluate((id) => {
    const { map } = window.__maid
    return map
      .querySourceFeatures('osm-areas')
      .some((f: any) => String(f.id) === id && f.properties.ro === 1)
  }, building)
  const clicked = await clickOutline(building)
  report(
    'read-only buildings: drawn faint, a click on its outline selects nothing',
    [true, []],
    [faint, clicked],
  )

  // the head of a read-only feature is no button of the type picker, but keeps the wiki's "i" of its type
  await page.evaluate((id) => {
    const url = new URL(location.href)
    url.searchParams.set('id', id)
    history.pushState(null, '', url)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, building)
  await settle()
  const typeName = await page.evaluate(
    (id) => window.__maid.engine.entity(id)?.preset?.name,
    building,
  )
  report(
    'read-only buildings: the head has no type picker, but the wiki "i" of the type',
    [0, 1],
    [
      await page.locator('[aria-description="Change the feature type"]').count(),
      await page.getByRole('button', { name: `About ${typeName}`, exact: true }).count(),
    ],
  )
  const sameTags = await page.evaluate((id) => {
    const { engine } = window.__maid
    const before = JSON.stringify(engine.entity(id)!.tags)
    engine.setTag(id, 'name', 'Filter test')
    return JSON.stringify(engine.entity(id)?.tags) === before
  }, building)
  // the delete the app runs (the edit menu and the Delete key): the engine refuses it here
  const deleted = (await runDelete(page, [building])) !== null
  const canUndo = await page.evaluate(() => {
    const { engine } = window.__maid
    engine.setSelected(null)
    return engine.undoState().canUndo as boolean
  })
  report(
    'read-only buildings: a tag change and a delete are refused, nothing to undo',
    [true, false, false],
    [sameTags, deleted, canUndo],
  )

  await setFilter(page, 'buildings', 'editable')
  now = await read()
  report('reset: as at the start', Object.values(start), Object.values(now))
  const changed = await page.evaluate((id) => {
    const { engine } = window.__maid
    engine.setTag(id, 'name', 'Filter test')
    const name = engine.entity(id)!.tags.name
    engine.undo()
    return name
  }, building)
  report('reset: the building can be edited again', 'Filter test', changed)
  report('reset: a click on its outline selects it again', [building], await clickOutline(building))
})

// A way with only a `note`, in boundary relations only (w189443226 in the small scene, like w269631786 that Tobias
// reported in Berlin): as in iD it is a boundary, so the boundaries filter hides it with its nodes, and read-only draws
// it locked. Every Maid starts with boundaries hidden.
const BOUNDARY_WAY = 'w189443226'
failed += await runCheck(sceneName, async ({ page, report, settle, drawnIn }) => {
  const look = async () => {
    const point = await page.evaluate((wayId) => {
      const { map, engine } = window.__maid
      engine.setSelected(null)
      const way = engine.data.way(wayId)
      if (!way) return null
      const a = engine.data.node(way.nodes[0]!)!.loc as [number, number]
      const b = engine.data.node(way.nodes[1]!)!.loc as [number, number]
      const middle: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      map.jumpTo({ center: middle, zoom: 19 })
      return map.project(middle)
    }, BOUNDARY_WAY)
    await settle()
    return point
  }
  const read = async () => {
    const end = await page.evaluate(
      (wayId) => window.__maid.engine.data.way(wayId)!.nodes[0]!,
      BOUNDARY_WAY,
    )
    const drawn = await drawnIn([BOUNDARY_WAY, end])
    const state = await page.evaluate((wayId) => {
      const { engine } = window.__maid
      return {
        relations: (engine.data.wayRelations.get(wayId) ?? []).map(
          (id: string) => engine.data.relation(id)?.tags.type,
        ),
        locked: engine.isLockedFeature(wayId),
        hidden: engine.hiddenCounts().boundaries ?? 0,
      }
    }, BOUNDARY_WAY)
    return { lines: drawn[BOUNDARY_WAY], endDrawn: (drawn[end] ?? []).length > 0, ...state }
  }
  const click = async (point: { x: number; y: number }) => {
    const box = await page.locator('.maplibregl-canvas').boundingBox()
    await page.mouse.click(box!.x + point.x, box!.y + point.y)
    await settle()
    return page.evaluate(() => window.__maid.engine.selected() as string[])
  }
  const point = await look()
  if (!point) {
    report(`find ${BOUNDARY_WAY}`, 'loaded', 'missing')
    return
  }
  let now = await read()
  report(
    'boundary member: only boundary relations, hidden with its end node and counted, a click selects nothing',
    [true, [], false, true, []],
    [
      now.relations.length > 0 && now.relations.every((type) => type === 'boundary'),
      now.lines,
      now.endDrawn,
      now.hidden > 0,
      await click(point),
    ],
  )
  await setFilter(page, 'boundaries', 'readonly')
  await settle()
  now = await read()
  report(
    'boundary member, boundaries read-only: drawn and locked, a click selects nothing',
    [['lines'], true, []],
    [now.lines, now.locked, await click(point)],
  )
  await setFilter(page, 'boundaries', 'editable')
  await settle()
  now = await read()
  report(
    'boundary member, boundaries editable: drawn, not locked, a click selects it',
    [['lines'], false, [BOUNDARY_WAY]],
    [now.lines, now.locked, await click(point)],
  )
})

// Undo and redo of filter changes in the panel: grey without a step, one step per change, a "Reset" is one step and can
// be redone, a new change ends the redo
failed += await runCheck(sceneName, async ({ page, report, settle }) => {
  const panel = page.getByRole('dialog', { name: 'Filters', exact: true })
  const undo = panel.getByRole('button', {
    name: /^(Undo filter change|No filter change to undo)$/,
  })
  const redo = panel.getByRole('button', {
    name: /^(Redo filter change|No filter change to redo)$/,
  })
  const param = () => page.evaluate(() => window.__maid.engine.filters.toParam())
  const enabled = async () => [await undo.isEnabled(), await redo.isEnabled()]
  const pick = (group: string, radio: string) =>
    panel
      .getByRole('radiogroup', { name: `${group}: what can be done`, exact: true })
      .getByRole('radio', { name: radio, exact: true })
      .click()
  await page.getByRole('button', { name: /^Filters/ }).click()
  await panel.waitFor()
  const start = await param()
  report('history: both buttons are grey before a change', [false, false], await enabled())
  await pick('Buildings', 'Hidden')
  await pick('Paths', 'Read-only')
  const changed = await param()
  report('history: undo is on after a change, redo stays grey', [true, false], await enabled())
  await undo.hover()
  await page.waitForTimeout(700)
  const tip = await page.getByRole('tooltip').innerText()
  report('history: the tooltip names what the filters will be', true, tip.includes('Paths:'))
  await panel.getByRole('button', { name: 'Reset', exact: true }).click()
  await settle()
  report('history: reset is back to the defaults', start, await param())
  await undo.click()
  await settle()
  report(
    'history: undo takes the reset back',
    [changed, true, true],
    [await param(), ...(await enabled())],
  )
  await redo.click()
  await settle()
  report('history: redo does the reset again', start, await param())
  await undo.click()
  await undo.click()
  await undo.click()
  await settle()
  report(
    'history: three undos go to the start, undo is grey again',
    [start, false, true],
    [await param(), ...(await enabled())],
  )
  await pick('Buildings', 'Read-only')
  report('history: a new change ends the redo', [true, false], await enabled())
})

// a link with a filter starts with it, in Maid's form and in iD's
for (const query of ['filters=buildings:hidden', '#disable_features=buildings'])
  failed += await runCheck(
    sceneName,
    async ({ page, report }) => {
      const state = await page.evaluate(() => {
        const { map, engine } = window.__maid
        const buildings = map
          .querySourceFeatures('osm-areas')
          .filter((f: any) => engine.data.way(String(f.id))?.tags.building).length
        return [engine.filters.toParam(), buildings, (engine.hiddenCounts().buildings ?? 0) > 0]
      })
      report(`${query}: starts with buildings hidden`, ['buildings:hidden', 0, true], state)
    },
    query,
  )

// A link's filters hold for the visit: the button marks them, the flyout says so, and "Use mine"
// goes back to the person's own choice, which is the default here (nothing is stored under automation).
// the dot is aria-hidden (the button's label and tooltip carry the meaning), so the check finds it by its data attribute
const LINK_MARK = '[data-from-link]'
const LINK_ROW = 'These filters come from the link.'
failed += await runCheck(
  sceneName,
  async ({ page, report }) => {
    const mark = page.locator(LINK_MARK)
    const panel = page.getByRole('dialog', { name: 'Filters', exact: true })
    const row = panel.getByText(LINK_ROW, { exact: true })
    const useMine = panel.getByRole('button', { name: 'Use mine', exact: true })
    report('link: the filter button shows the mark', 1, await mark.count())
    await page.getByRole('button', { name: /^Filters/ }).click()
    await panel.waitFor()
    report(
      'link: the flyout has the row and "Use mine"',
      [1, 1],
      [await row.count(), await useMine.count()],
    )
    await useMine.click()
    // the URL is written a moment after the click (nuqs), so wait for the parameter to go
    await page
      .waitForFunction(() => !new URL(location.href).searchParams.has('filters'), undefined, {
        timeout: 3000,
      })
      .catch(() => undefined)
    report(
      'use mine: the URL has no filters, no mark, no row, buildings shown again',
      [null, 0, 0, 0],
      [
        new URL(page.url()).searchParams.get('filters'),
        await mark.count(),
        await row.count(),
        await page.evaluate(() => window.__maid.engine.hiddenCounts().buildings ?? 0),
      ],
    )
  },
  'filters=buildings:hidden',
)

// A change of the person while the link's filters hold: the mark goes, the URL holds the new choice
failed += await runCheck(
  sceneName,
  async ({ page, report }) => {
    const mark = page.locator(LINK_MARK)
    const panel = page.getByRole('dialog', { name: 'Filters', exact: true })
    await page.getByRole('button', { name: /^Filters/ }).click()
    await panel.waitFor()
    await panel
      .getByRole('radiogroup', { name: 'Buildings: what can be done', exact: true })
      .getByRole('radio', { name: 'Read-only', exact: true })
      .click()
    await page
      .waitForFunction(
        () => new URL(location.href).searchParams.get('filters') === 'buildings:readonly',
        undefined,
        { timeout: 3000 },
      )
      .catch(() => undefined)
    report(
      'a change while the link holds: no mark, no row, the URL holds the new choice',
      [0, 0, 'buildings:readonly'],
      [
        await mark.count(),
        await panel.getByText(LINK_ROW, { exact: true }).count(),
        new URL(page.url()).searchParams.get('filters'),
      ],
    )
  },
  'filters=buildings:hidden',
)

process.exit(failed ? 1 : 0)
