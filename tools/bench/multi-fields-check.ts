/**
 * Check of the fields that modules bring, with several roads selected (`--app bicycle`: traffic signs, surface and
 * smoothness, speed limit). Roads with different signs and one without: the field lists each value with its pictures
 * and how many roads have it, writes nothing by itself, a click takes a value over for all as one undo step, the search
 * sets a new one, and the roads of a hovered value are highlighted. Automation runs in English.
 *
 *   bun run check-multi-fields [scene] --app bicycle
 *
 * Screenshots of the sidebar, light and dark, in `reports/multi-fields/`.
 */
import { mkdirSync } from 'node:fs'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'
const OUT = 'reports/multi-fields'
mkdirSync(OUT, { recursive: true })

type Tags = Record<string, string>

const KEYS = [
  'traffic_sign',
  'traffic_sign:forward',
  'traffic_sign:backward',
  'cycleway:left:traffic_sign',
  'source:traffic_sign:mapillary',
  'surface',
  'smoothness',
  'maxspeed',
  'maxspeed:conditional',
  'maxspeed:type',
  'source:maxspeed',
  'zone:maxspeed',
]

const failed = await runCheck(sceneName, async ({ page, report, settle }) => {
  const ids = await page.evaluate(() => {
    const { map, engine } = window.__maid
    const found = new Set<string>()
    for (const f of map.querySourceFeatures('osm-lines')) {
      const id = String(f.id ?? '')
      const way = id.startsWith('w') && engine.data.way(id)
      if (way && way.tags.highway === 'residential') found.add(id)
      if (found.size === 4) break
    }
    return [...found]
  })
  if (ids.length < 4) {
    report('find four residential roads', 4, ids.length)
    return
  }
  const tagsOf = () =>
    page.evaluate(
      (ids) => ids.map((id) => ({ ...window.__maid.engine.data.way(id)!.tags })),
      ids,
    ) as Promise<Tags[]>
  const valuesOf = async (key: string) => (await tagsOf()).map((tags) => tags[key] ?? null)
  const undoLabel = () => page.evaluate(() => window.__maid.engine.undoState().undoLabel ?? null)
  const undo = async () => {
    await page.evaluate(() => window.__maid.engine.undo())
    await settle()
  }
  const select = async (list: string[]) => {
    await page.evaluate((list) => {
      const url = new URL(location.href)
      url.searchParams.set('id', list.join(','))
      history.pushState(null, '', url)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, list)
    await settle()
  }
  /** One step that gives each road these tags of the fields, and no others of them */
  const setup = async (each: Tags[]) => {
    await page.evaluate(
      ({ ids, each, keys }) => {
        window.__maid.engine.changeTagsEach(
          ids.map((id, index) => ({ id, set: each[index]!, remove: keys })),
          'Setup',
        )
      },
      { ids, each, keys: KEYS },
    )
    await settle()
  }
  const sidebar = page.locator('aside').first()
  const row = (field: string) => sidebar.locator(`[data-field-id="${field}"]`)
  const shots = async (name: string, field: string) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      await row(field).scrollIntoViewIfNeeded()
      await page.mouse.move(800, 5)
      await page.waitForTimeout(250)
      await sidebar.screenshot({ path: `${OUT}/${name}-${colorScheme}.png` })
    }
    await page.emulateMedia({ colorScheme: 'light' })
  }

  // --- traffic signs: two with a zone, one with a sign per direction, one without ---
  const ZONE = 'DE:274.1[30],1020-30'
  await setup([
    { traffic_sign: ZONE },
    { traffic_sign: 'zone' },
    { 'traffic_sign:forward': 'DE:220-10' },
    {},
  ])
  const before = await tagsOf()
  await select(ids)
  const signs = row('traffic_sign_way')
  const variants = signs.locator('[data-sign-variant]')
  await variants.first().waitFor()
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sign-variant] img').length >= 3,
    undefined,
    { timeout: 10000 },
  )
  report('a row per distinct value', 4, await variants.count())
  const texts = await variants.allInnerTexts()
  report(
    'with the value as it is tagged, the road without a sign last',
    [true, true, true, true],
    [
      texts[0]?.includes(ZONE),
      texts[1]?.includes('zone'),
      texts[2]?.includes("In the way's direction") && texts[2].includes('DE:220-10'),
      texts[3]?.includes('No traffic sign'),
    ],
  )
  report(
    'and how many roads have it',
    [true, true, true, true],
    texts.map((text) => text.includes('1 of 4')),
  )
  report(
    'a value with two signs shows two pictures',
    2,
    await variants.nth(0).locator('img').count(),
  )
  report(
    'a sign of one direction shows its picture',
    1,
    await variants.nth(2).locator('img').count(),
  )
  report(
    'a value that is no known sign shows none',
    0,
    await variants.nth(1).locator('img').count(),
  )
  report('showing the field writes nothing', [before, 'Setup'], [await tagsOf(), await undoLabel()])
  await shots('traffic-signs-mixed', 'traffic_sign_way')

  const related = () =>
    page.evaluate((ids) => {
      const { map } = window.__maid
      return ids.map((id) =>
        ['osm-lines', 'edit-lines'].some(
          (source) =>
            map.getSource(source) && map.getFeatureState({ source, id })?.related === true,
        ),
      )
    }, ids)
  await variants.nth(2).hover()
  await settle()
  report('a hovered value highlights its road', [false, false, true, false], await related())

  await variants.nth(0).getByRole('button').click()
  await settle()
  report('a click gives the value to all', [ZONE, ZONE, ZONE, ZONE], await valuesOf('traffic_sign'))
  report(
    'and no sign of a direction stays behind',
    [null, null, null, null],
    await valuesOf('traffic_sign:forward'),
  )
  report('the highlight ends with the choice', [false, false, false, false], await related())
  report('the field is the normal one again', 2, await signs.locator('[data-sign-row]').count())
  report(
    'with its button for the directions',
    1,
    await signs.getByRole('button', { name: 'Different per direction' }).count(),
  )
  await undo()
  report('one undo takes it back', [before, 'Setup'], [await tagsOf(), await undoLabel()])
  report('and the values are listed again', 4, await variants.count())

  await signs.getByRole('combobox').fill('DE:240')
  await page.keyboard.press('Enter')
  await settle()
  report(
    'the search sets a new sign for all',
    [
      ['DE:240', 'DE:240', 'DE:240', 'DE:240'],
      [null, null, null, null],
    ],
    [await valuesOf('traffic_sign'), await valuesOf('traffic_sign:forward')],
  )
  await undo()
  report('as one undo step', before, await tagsOf())

  await variants.nth(3).getByRole('button').click()
  await settle()
  report(
    '"No traffic sign" removes it from all',
    [
      [null, null, null, null],
      [null, null, null, null],
    ],
    [await valuesOf('traffic_sign'), await valuesOf('traffic_sign:forward')],
  )
  await undo()

  // --- a sign of a bike lane that only the last road has: the field is there, whichever road comes first ---
  await setup([{}, {}, {}, { 'cycleway:left:traffic_sign': 'DE:237' }])
  await row('cycleway_left_traffic_sign').locator('[data-sign-variant]').first().waitFor()
  report(
    'a field that only one road has a value for is shown',
    2,
    await row('cycleway_left_traffic_sign').locator('[data-sign-variant]').count(),
  )

  // --- surface and smoothness ---
  await setup([
    { surface: 'asphalt', smoothness: 'good' },
    { surface: 'asphalt', smoothness: 'good' },
    { surface: 'sett', smoothness: 'good' },
    { smoothness: 'good' },
  ])
  const surfaces = row('surface_smoothness')
  const tile = surfaces.getByRole('button', { name: /Surface.*Multiple values/ })
  await tile.waitFor()
  report(
    'the surface tile says the roads differ, smoothness shows the shared level',
    [1, 1],
    [await tile.count(), await surfaces.getByRole('button', { name: /Mostly even/ }).count()],
  )
  await shots('surface-mixed', 'surface_smoothness')
  await tile.click()
  const group = page.getByRole('group', { name: 'In the selection' })
  report(
    'its picker starts with the values in use',
    ['Asphalt (2)', true],
    [
      (await group.getByRole('option').first().innerText()).split('\n').at(-1),
      (await group.getByRole('option').count()) === 2,
    ],
  )
  await group.getByRole('option').first().click()
  await settle()
  report(
    'a choice goes to all',
    ['asphalt', 'asphalt', 'asphalt', 'asphalt'],
    await valuesOf('surface'),
  )
  await undo()
  report('as one undo step', ['asphalt', 'asphalt', 'sett', null], await valuesOf('surface'))

  // --- the speed limit: the whole editor while the roads agree, a plain row per key while they differ ---
  await setup([{ maxspeed: '50' }, { maxspeed: '50' }, { maxspeed: '50' }, { maxspeed: '50' }])
  const speed = row('maxspeed')
  report(
    'equal speed limits have the speed limit editor',
    true,
    (await speed.getByRole('button', { name: 'Different per direction' }).count()) > 0,
  )
  const RULE = '30 @ (22:00-06:00)'
  await setup([
    { maxspeed: '50' },
    { maxspeed: '50', 'maxspeed:conditional': RULE },
    { maxspeed: '50' },
    { maxspeed: '50' },
  ])
  report(
    'roads that differ in a rule: the shared speed, and the rule as "Multiple values"',
    ['50', 'Multiple values'],
    [
      await speed.getByRole('textbox').first().inputValue(),
      await speed.getByLabel('maxspeed:conditional').getAttribute('placeholder'),
    ],
  )
  await shots('maxspeed-mixed', 'maxspeed')
  report('and nothing is written', [null, RULE, null, null], await valuesOf('maxspeed:conditional'))

  // --- the TILDA checklist of one road: from a missing sign to its field, which is not a row yet ---
  const SIGN_KEY = 'cycleway:right:traffic_sign'
  await setup([{}, {}, {}, {}])
  await page.evaluate((id) => {
    window.__maid.engine.changeTagsEach(
      [{ id, set: { 'cycleway:right': 'lane', 'cycleway:right:lane': 'exclusive' }, remove: [] }],
      'Lane',
    )
  }, ids[0]!)
  await select([ids[0]!])
  const attribute = sidebar.locator(`[data-tilda-attribute="${SIGN_KEY}"]`)
  const laneSign = row('cycleway_right_traffic_sign')
  const toField = attribute.locator('[data-tilda-to-field]')
  await attribute.waitFor()
  report('a missing sign of a lane links to its field', 1, await toField.count())
  report(
    'and its one quick answer is in words',
    1,
    await attribute.getByRole('button', { name: 'No sign' }).count(),
  )
  report('the field is not shown yet', 0, await laneSign.count())
  await attribute.scrollIntoViewIfNeeded()
  await sidebar.screenshot({ path: `${OUT}/tilda-missing-sign.png` })
  const focused = () =>
    page.waitForFunction(
      () => !!document.activeElement?.closest('[data-field-id="cycleway_right_traffic_sign"]'),
      undefined,
      { timeout: 5000 },
    )
  await toField.click()
  await focused()
  report('the link shows the field and focuses it', 1, await laneSign.count())
  report('and writes nothing', null, (await tagsOf())[0]![SIGN_KEY] ?? null)
  await page.waitForTimeout(800)
  await sidebar.screenshot({ path: `${OUT}/tilda-sign-field.png` })
  await sidebar.getByRole('button', { name: 'Fields', exact: true }).press('Enter')
  report('with the fields folded the field is not shown', false, await laneSign.isVisible())
  await toField.click()
  await focused()
  report('the link unfolds them', true, await laneSign.isVisible())
  await laneSign.getByRole('combobox').fill('DE:237')
  await page.keyboard.press('Enter')
  await settle()
  report('a sign entered there is tagged', 'DE:237', (await tagsOf())[0]![SIGN_KEY])
  report('and the checklist no longer asks for it', 0, await toField.count())
})

process.exit(failed ? 1 : 0)
