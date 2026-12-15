/**
 * Display check for Maid: W draws the wireframe and back, G highlights the changes and back, as iD does. The map's
 * layers and the features' `ed` property are read after each key; the URL's `display` follows the engine, and a link
 * with `display=` starts with it. In the inspector, G shows what was edited on the fields and the tags.
 *
 *   bun tools/bench/display-check.ts [scene]
 */
import { EDIT_SOURCES, SOURCES, WIRE_WIDTH } from '../../packages/renderer/src/layers'
import { pickBuildingAndRoad } from './check-helpers'
import { runCheck, type Check } from './check-page'

const sceneName = process.argv[2] ?? 'small'

/** What the map shows now: the display, the URL's, and the three things the look and the wireframe differ in */
const shown = (page: Check['page']) =>
  page.evaluate((wireWidth) => {
    const { engine, map } = window.__maid
    // the layers stay in the style and are hidden by visibility (layers.ts), so the visibility is what is read
    const visible = (layer: string) => map.getLayoutProperty(layer, 'visibility') !== 'none'
    return {
      display: engine.display,
      param: new URL(window.location.href).searchParams.get('display'),
      // the look draws the band along the inside of areas and a casing under each road; the wireframe draws neither
      band: visible('area-fill-partial'),
      casing: visible('line-casing-0'),
      // the wireframe's stroke width (layers.ts WIRE_WIDTH: 1.5px, 1px when read-only); the look's comes from the feature
      strokeWire: JSON.stringify(map.getPaintProperty('line-stroke-0', 'line-width')) === wireWidth,
      halo: visible('edit-halo-areas'),
    }
  }, JSON.stringify(WIRE_WIDTH))

/**
 * The `ed` property of each feature (what an edit changed), by id; null for one that was not edited. An edited feature
 * is drawn by its copy on the edit source: the original is hidden through feature state while it is edited, and keeps
 * the `ed` it had before the edit. So the copy is read first, and the original only when there is no copy.
 */
const editsOf = (page: Check['page'], ids: { building: string; road: string }) =>
  page.evaluate(
    ({ building, road, sources }) => {
      const { map } = window.__maid
      const edit = (drawn: string[], id: string) => {
        for (const source of drawn) {
          const ed = map.querySourceFeatures(source).find((f: any) => String(f.id) === id)
            ?.properties?.ed
          if (ed) return ed
        }
        return null
      }
      return { building: edit(sources.areas, building), road: edit(sources.lines, road) }
    },
    {
      ...ids,
      sources: {
        areas: [EDIT_SOURCES.areas, SOURCES.areas],
        lines: [EDIT_SOURCES.lines, SOURCES.lines],
      },
    },
  )

// the keys, the URL and the layers, in one visit: each step reads what the map shows after it
let failed = await runCheck(sceneName, async ({ page, report, settle }) => {
  const { building, road } = await pickBuildingAndRoad(page)
  if (!building || !road) {
    report('find a building and a residential road', 'both drawn', { building, road })
    return
  }
  const look = await shown(page)
  report(
    'start: the normal look, no display in the URL',
    { display: 'normal', param: null, band: true, casing: true, strokeWire: false, halo: false },
    look,
  )

  await page.keyboard.press('w')
  await settle()
  report(
    'W: the wireframe, the URL says wireframe',
    {
      display: 'wireframe',
      param: 'wireframe',
      band: false,
      casing: false,
      strokeWire: true,
      halo: false,
    },
    await shown(page),
  )
  await page.keyboard.press('w')
  await settle()
  report('W again: back to the look as it was', look, await shown(page))

  // an edit to highlight: a tag of the building (the inspector's way, through the engine)
  await page.evaluate((id) => window.__maid.engine.setTag(id, 'name', 'Display test'), building)
  await settle()
  await page.keyboard.press('g')
  await settle()
  const after = await shown(page)
  const eds = await editsOf(page, { building, road })
  // the halo of an edited area is drawn by its twin on the edit source (`--edit`); the original has no halo of its own
  const haloDrawn = await page.evaluate(
    (id) =>
      window.__maid.map
        .queryRenderedFeatures(undefined, { layers: ['edit-halo-areas', 'edit-halo-areas--edit'] })
        .some((f: any) => String(f.id) === id),
    building,
  )
  report(
    'G: the changes in colour: the edited building has its halo, the road none',
    {
      display: 'edits',
      param: 'edits',
      band: true,
      casing: true,
      strokeWire: false,
      halo: true,
      building: 'retagged',
      road: null,
      haloDrawn: true,
    },
    { ...after, building: eds.building, road: eds.road, haloDrawn },
  )
  await page.keyboard.press('g')
  await settle()
  report('G again: back to the look, the URL has no display', look, await shown(page))

  // W from the changes goes to the wireframe, not to the look
  await page.keyboard.press('g')
  await settle()
  await page.keyboard.press('w')
  await settle()
  report(
    'from the changes, W: the wireframe',
    {
      display: 'wireframe',
      param: 'wireframe',
      band: false,
      casing: false,
      strokeWire: true,
      halo: false,
    },
    await shown(page),
  )

  // a reload keeps the display: the URL is the live state
  await page.reload()
  await page.waitForFunction(() => window.__bench !== undefined, undefined, { timeout: 30000 })
  await page.evaluate(() => window.__bench.ready())
  await settle()
  report(
    'reload: the wireframe is still shown, from the URL',
    {
      display: 'wireframe',
      param: 'wireframe',
      band: false,
      casing: false,
      strokeWire: true,
      halo: false,
    },
    await shown(page),
  )
})

// the inspector: a dot on an edited field, a tint on an edited tag, the removed tags; nothing in the normal display
failed += await runCheck(sceneName, async ({ page, report, settle }) => {
  const { building, road } = await pickBuildingAndRoad(page)
  if (!building || !road) {
    report('find a building and a residential road', 'both drawn', { building, road })
    return
  }
  const hints = () =>
    page.evaluate(() => {
      const cells = [...document.querySelectorAll<HTMLElement>('[data-col][data-change]')]
      const dots = [...document.querySelectorAll<HTMLElement>('[role="img"][data-change]')]
      return {
        cells: cells.map(
          (cell) =>
            `${cell.parentElement?.querySelector<HTMLTextAreaElement>('[data-col="key"] textarea')?.value} ${cell.dataset.col} ${cell.dataset.change}: ${cell.querySelector('textarea')?.getAttribute('aria-description')}`,
        ),
        fields: dots.map(
          (dot) =>
            `${dot.closest<HTMLElement>('[data-field-id]')?.dataset.fieldId} ${dot.dataset.change}: ${dot.title}`,
        ),
        removed: document.querySelector('[data-removed-tags]')?.textContent ?? null,
      }
    })
  const none = { cells: [], fields: [], removed: null }
  const before = await page.evaluate((id) => {
    const { engine } = window.__maid
    engine.setSelected([id])
    return engine.entity(id)?.tags as Record<string, string>
  }, road)
  await page.waitForSelector('[data-col="value"]')
  const other = Object.keys(before).find((key) => !['highway', 'name'].includes(key))
  console.log(`road ${road}: ${JSON.stringify(before)}`)
  await page.evaluate(
    ({ id, remove }) => {
      const { engine } = window.__maid
      engine.setTag(id, 'name', 'Display test')
      engine.setTag(id, 'lanes', '7')
      engine.setTag(id, 'display_test', 'yes')
      if (remove) engine.setTag(id, remove, undefined)
      // the same sidewalk on both sides becomes a left one only: a changed left side and a removed right one
      engine.setTag(id, 'sidewalk:both', undefined)
      engine.setTag(id, 'sidewalk:left', 'yes')
    },
    { id: road, remove: other },
  )
  await settle()
  report('inspector, normal display: no hints', none, await hints())
  await page.keyboard.press('g')
  await settle()
  const shown = await hints()
  console.log(JSON.stringify(shown))
  report(
    'inspector, G: the changed name and the added tag are tinted, with the value before',
    { name: true, added: true },
    {
      name: shown.cells.includes(`name value changed: Changed, before: ${before.name}`),
      added:
        shown.cells.includes('display_test key added: Added') &&
        shown.cells.includes('display_test value added: Added'),
    },
  )
  report(
    'inspector, G: a dot on the name field',
    true,
    shown.fields.some((field) => field === `name changed: Changed, before: ${before.name}`),
  )
  const sidewalk = before['sidewalk:both']
  if (sidewalk) {
    report(
      'inspector, G: each side of the sidewalk by its own change, the removed one in its cell',
      [
        `sidewalk:{side} value changed: Changed, before: ${sidewalk}`,
        `sidewalk:{side} right removed: Removed, before: ${sidewalk}`,
      ],
      shown.cells.filter((cell) => cell.startsWith('sidewalk')),
    )
  }
  report(
    'inspector, G: the removed tag is listed',
    `− ${other}=${other && before[other]}`,
    shown.removed,
  )
  // the inspector in light and dark, to look at: high enough for the fields and the tags in one picture
  await page.setViewportSize({ width: 1600, height: 2200 })
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await settle()
    const path = `reports/display-check/inspector-${colorScheme}.png`
    await page.locator('aside', { has: page.getByRole('grid') }).screenshot({ path })
    console.log(`wrote ${path}`)
  }
  await page.keyboard.press('g')
  await settle()
  report('inspector, G again: no hints', none, await hints())

  // several features: what was edited on one of them is a change of the shared list
  await page.evaluate((ids) => window.__maid.engine.setSelected(ids), [road, building])
  await page.keyboard.press('g')
  await settle()
  const several = await hints()
  report(
    'inspector, several features, G: the name edited on one of them is tinted',
    true,
    several.cells.some((cell) =>
      cell.startsWith(`name value changed: Changed, before: ${before.name}`),
    ),
  )
})

// a link starts with its display, and the URL keeps it
failed += await runCheck(
  sceneName,
  async ({ page, report }) => {
    report(
      'display=edits: starts with the changes in colour, the URL keeps it',
      { display: 'edits', param: 'edits', band: true, casing: true, strokeWire: false, halo: true },
      await shown(page),
    )
  },
  'display=edits',
)

// a value that is not one of the two is no display: the look, and the URL is corrected to none
failed += await runCheck(
  sceneName,
  async ({ page, report }) => {
    report(
      'display=full: not a display, the look and no display in the URL',
      { display: 'normal', param: null, band: true, casing: true, strokeWire: false, halo: false },
      await shown(page),
    )
  },
  'display=full',
)

process.exit(failed ? 1 : 0)
