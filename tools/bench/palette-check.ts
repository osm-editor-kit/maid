/**
 * Check of the command palette (docs/design/command-palette.md): Ctrl/Cmd+K opens it and the letters typed right after
 * reach its field; a command runs with Enter; the map's shortcuts stay off; the scopes (`>`, `+`, `@`, `#`) and Backspace;
 * Shift+Enter keeps it open; a feature type starts adding; with a selection the edit commands are there and one previews
 * on the map; recently used comes first; a panel of the top bar opens; Escape closes and gives the keys back.
 *
 *   bun tools/bench/palette-check.ts [scene] [--app maid|bicycle|parking]
 *
 * Needs `bun run dev`. The small scene has streets in view.
 */
import { pickBuildingAndRoad } from './check-helpers'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'

const failed = await runCheck(sceneName, async ({ page, report, settle }) => {
  const palette = page.getByTestId('palette')
  const field = palette.getByRole('combobox')
  const option = (id: string) => palette.locator(`[data-entry="${id}"]`)
  const activeEntry = () => palette.locator('[aria-selected="true"]').getAttribute('data-entry')
  const mode = () => page.evaluate(() => window.__maid.engine.mode)
  const open = () => page.keyboard.press('ControlOrMeta+k')
  const closed = () => palette.waitFor({ state: 'detached' })
  const filterState = (id: string) =>
    page.evaluate((id) => window.__maid.engine.filters.states()[id], id)

  // --- open and run ---
  await open()
  await page.keyboard.type('line')
  report('the letters typed right after the key reach the field', 'line', await field.inputValue())
  report('typing starts none of the map shortcuts', 'browse', await mode())
  report('the first row is the command of that name', 'add:line', await activeEntry())
  await page.keyboard.press('Enter')
  await closed()
  report('Enter runs it and closes the palette', 'draw-line', await mode())
  await page.keyboard.press('Escape')
  report('Escape is the map key again', 'browse', await mode())

  // --- recently used, and the second press ---
  await open()
  report('the command used last is the first row', 'add:line', await activeEntry())
  await open()
  await closed()
  report('the same key closes it', 0, await palette.count())

  // --- scopes ---
  await open()
  await page.keyboard.type('#buildings hide')
  report('# goes into the filters', 'filter:buildings:hidden', await activeEntry())
  await page.keyboard.press('Shift+Enter')
  report('Shift+Enter runs and stays open', 1, await palette.count())
  report('the filter is hidden', 'hidden', await filterState('buildings'))
  await field.fill('')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('zoom in')
  report('Backspace goes back to everything', 'map:zoom-in', await activeEntry())
  await page.keyboard.press('Escape')
  await closed()

  // --- feature types ---
  await open()
  await page.keyboard.type('+cafe')
  report('+ finds the feature type', 'type:add:point:amenity/cafe', await activeEntry())
  await page.keyboard.press('Enter')
  await closed()
  report('it starts adding one', 'add-point', await mode())
  await page.keyboard.press('Escape')

  // --- a selection ---
  const way = await page.evaluate(() => {
    const { engine, map } = window.__maid
    const box = map.getCanvas().getBoundingClientRect()
    for (const feature of map.queryRenderedFeatures()) {
      const id = String(feature.id ?? '')
      const found = id.startsWith('w') ? engine.data.way(id) : undefined
      const start = found && engine.data.node(found.nodes[0]!)?.loc
      if (!found?.tags.highway || !found.tags.name || !start) continue
      const at = map.project([start[0], start[1]])
      if (at.x > 0 && at.y > 0 && at.x < box.width && at.y < box.height) {
        return { id, name: found.tags.name }
      }
    }
    return undefined
  })
  report('the scene has a named street in view', true, way !== undefined)
  if (!way) return
  await open()
  await page.keyboard.type(`@${way.name}`)
  await page.keyboard.press('Enter')
  await closed()
  const selected = await page.evaluate(() => window.__bench.selected())
  report(
    '@ goes to a feature of that name',
    way.name,
    await page.evaluate((id) => window.__maid.engine.entity(id ?? null)?.tags.name, selected[0]),
  )
  await page.evaluate((id) => window.__bench.select(id), way.id)
  await settle()
  await open()
  await page.keyboard.type('>reverse')
  report('the edit commands are there', 'edit:reverse', await activeEntry())
  await page.keyboard.press('Enter')
  await closed()
  report(
    'the edit can be undone',
    true,
    await page.evaluate(() => window.__maid.engine.undoState().canUndo),
  )
  await open()
  await page.keyboard.type('undo')
  const undone = await page.evaluate(() => window.__maid.engine.undoState().undoLabel)
  report(
    'the undo row says what it takes back',
    true,
    undone !== undefined &&
      ((await palette.locator('[data-entry="edits:undo"]').textContent()) ?? '').includes(undone),
  )
  await page.keyboard.press('Enter')
  await closed()
  report(
    'undo takes it back',
    false,
    await page.evaluate(() => window.__maid.engine.undoState().canUndo),
  )
  await open()
  await page.keyboard.type('+cycle')
  report(
    'with a selection the types change it',
    true,
    ((await activeEntry()) ?? '').startsWith('type:change:'),
  )
  await field.fill('')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('lindenst')
  report(
    'outside that scope no type that only looks alike is offered',
    0,
    await palette.locator('[data-entry="type:change:tourism/wilderness_hut"]').count(),
  )
  await page.keyboard.press('Escape')
  await closed()
  report(
    'Escape closes and keeps the selection',
    [way.id],
    await page.evaluate(() => window.__bench.selected()),
  )

  // --- what it opens ---
  await open()
  await page.keyboard.type('filters')
  report('the filters are found by name', 'open:filters', await activeEntry())
  await page.keyboard.press('Enter')
  await closed()
  await page.getByRole('dialog', { name: 'Filters', exact: true }).waitFor()
  report(
    'the flyout is open',
    1,
    await page.getByRole('dialog', { name: 'Filters', exact: true }).count(),
  )
  await open()
  await page.getByRole('dialog', { name: 'Filters', exact: true }).waitFor({ state: 'detached' })
  report('the palette closes an open flyout', 1, await palette.count())
  await page.keyboard.type('nowhere to be found')
  report('a text that finds nothing offers the place search', 'places', await activeEntry())
  await page.keyboard.press('Enter')
  const search = page.getByRole('search').getByRole('searchbox')
  await search.waitFor()
  report('the search has the text', 'nowhere to be found', await search.inputValue())
  await page.keyboard.press('Escape')
  await search.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await search.waitFor()
  report('the search button opens an empty search', '', await search.inputValue())
  await page.keyboard.press('Escape')

  // --- the preview goes with its row ---
  await open()
  await page.keyboard.type('#buildings editable')
  await page.keyboard.press('Enter')
  await closed()
  await settle()
  const { building } = await pickBuildingAndRoad(page)
  report('the scene has a building in view', true, building !== undefined)
  await page.evaluate((id) => window.__bench.select(id ?? null), building)
  await settle()
  // the star in the inspector's head: the building's type becomes a favourite
  await page
    .getByRole('button', { name: /^Add .+ to favourites$/ })
    .first()
    .click()
  const previewed = () =>
    page.evaluate(() => {
      const features: unknown = Reflect.get(window.__maid.engine, 'previewFeatures')
      return Array.isArray(features) && features.length > 0
    })
  await open()
  await page.keyboard.type('>make round')
  report('the marked row shows on the map what it would do', true, await previewed())
  await page.keyboard.type('xx')
  report('a row that is gone takes its preview along', false, await previewed())

  // --- the focus, the types before a search ---
  await field.fill('')
  await palette.getByText('Selection', { exact: true }).click()
  await page.keyboard.press('Backspace')
  await page.keyboard.type('+')
  report('a click beside the rows leaves the keys with the field', 1, await palette.count())
  report(
    'before anything is typed the favourites come first',
    await page.evaluate(
      (id) => `type:change:${window.__maid.engine.entity(id ?? null)?.preset?.id}`,
      building,
    ),
    await activeEntry(),
  )
  report(
    'under their own heading',
    1,
    await palette.getByRole('group', { name: 'Favourites', exact: true }).count(),
  )
  await page.keyboard.press('Escape')
  await closed()

  // --- a switch of the photos: the URL says it, no photo is asked for (made-up browser) ---
  await open()
  await page.keyboard.type('panoramax on')
  report('a switch is found with on and off', 'street-imagery:panoramax', await activeEntry())
  await page.keyboard.press('Shift+Enter')
  await settle()
  report('it turns the photos on', true, /photo_overlay=[^&]*panoramax/.test(page.url()))
  await page.keyboard.press('Shift+Enter')
  await settle()
  report('and off again, still open', false, /photo_overlay=[^&]*panoramax/.test(page.url()))
  await page.keyboard.press('Escape')
  await closed()

  // --- pointer ---
  await page.getByRole('button', { name: 'Commands', exact: true }).click()
  await option('map:wireframe').dblclick()
  await closed()
  report(
    'a double click runs a row once',
    'wireframe',
    await page.evaluate(() => window.__maid.engine.display),
  )

  // --- the reset, last: an app's own states may make the streets read-only ---
  await open()
  await page.keyboard.type('#buildings hide')
  await page.keyboard.press('Enter')
  await closed()
  await open()
  await page.keyboard.type('reset all filters')
  await page.keyboard.press('Enter')
  await closed()
  report(
    'the reset puts the filter back to the state the editor starts with',
    await page.evaluate(
      () => window.__maid.editor.filters.find((filter) => filter.id === 'buildings')?.state,
    ),
    await filterState('buildings'),
  )
})

process.exit(failed ? 1 : 0)
