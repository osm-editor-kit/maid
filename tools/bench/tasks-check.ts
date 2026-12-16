/**
 * Task list check for module-tasks (ADR 0013): `?tasks=<url>` with fixtures/tasks/small.tasks.geojson from the mock,
 * on the small scene. The progress is kept in the browser only, which automation switches off (`isAutomated`), so
 * nothing about it is checked here (local.test.ts covers it):
 *
 * - the dock tab "Tasks" with 40 open tasks; a row selects its way and shows the task in the inspector;
 * - "Next open task" walks the rows of the list from top to bottom, "Previous" goes back, the order stays while the map
 *   moves and after a reload, and "Sort again from here" starts it at the task in view (screenshots in
 *   `reports/shots/tasks/`);
 * - the hint in the inspector: on the way of the current task, of another task, on several ways, not on a way without
 *   a task, and when the list opens after the way was selected; a click on it opens the task;
 * - an option's diff and "Apply": the tags change in one undo step, the task is done;
 * - "Ignore" on another task;
 * - undo takes the tags back;
 * - a "create" option adds a tagged node at the task's point, a "delete" option deletes the task's node; each is
 *   one undo step, and undo also takes the done status back;
 * - a task whose way is deleted in OSM (the mock's 410 for w9900000001, history/README.md) says so, with who deleted
 *   it and a link to its history, marks its row and is ignored with one click; a way that is nowhere (404) and one
 *   whose load fails (a 503 routed here) have their own texts, and "Try again" asks again;
 * - a task with 20 photos: the title keeps its room, the photos fold behind a button;
 * - performance: a list of 20 000 tasks, from the URL to the counts, and a status click to the new count
 *   (`reports/tasks-perf.json`).
 *
 *   bun tools/bench/tasks-check.ts [scene] [--app maid|bicycle|parking]
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { syntheticTasks } from '../../packages/tasks/src/index.ts'
import { PORTS } from '../ports'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'
const MOCK = `http://localhost:${PORTS.mockApi}`
const TASKS_URL = `${MOCK}/tasks/small.tasks.geojson`
/** A large list for the timings, served by the page's route under a local URL (the mock serves only fixtures) */
const BIG_URL = `${MOCK}/tasks-big/synthetic-20000.geojson`
/** A list with a "create" and a "delete" option, served the same way */
const EDIT_URL = `${MOCK}/tasks-edit/create-delete.geojson`
/** A list whose ways are not in OSM: deleted, never there, and one whose load fails */
const GONE_URL = `${MOCK}/tasks-gone/gone.geojson`
/** A task with 20 photos and a long title */
const PHOTOS_URL = `${MOCK}/tasks-photos/photos.geojson`
const REPORT = join(import.meta.dir, '../../reports/tasks-perf.json')

/** Screenshots of the list's order and of the hint in the inspector */
const SHOTS = join(import.meta.dir, '../../reports/shots/tasks')

const timings: Record<string, number> = {}

const code = await runCheck(
  sceneName,
  async ({ page, report, settle }) => {
    const byId = (id: string) => page.getByTestId(id)
    const count = async (status: string) =>
      Number((await byId(`tasks-count-${status}`).textContent())?.replace(/\D/g, '') || 'NaN')
    const tags = (id: string) =>
      page.evaluate(
        (id) => ({ ...window.__maid.editor.history.staging.graph.hasEntity(id)?.tags }),
        id,
      )
    const undoLabel = () => page.evaluate(() => window.__maid.engine.undoState().undoLabel ?? null)
    /** After a reload or a new address: the bench API is there again and the map is ready */
    const ready = async () => {
      await page.waitForFunction(() => window.__bench !== undefined, undefined, { timeout: 30_000 })
      await page.evaluate(() => window.__bench.ready())
    }
    // --- the list from the URL ---
    await byId('tasks-view').waitFor({ timeout: 15_000 })
    report(
      'the dock has the "Task lists (n)" tab',
      1,
      await page.getByRole('tab', { name: /^Task lists \(\d+\)$/ }).count(),
    )
    report(
      '40 tasks, all open',
      [40, 0, 0, 0],
      [await count('open'), await count('done'), await count('ignored'), await count('skipped')],
    )

    // --- the order of the list is the order of "Next open task" ---
    const rowIds = () =>
      page
        .locator('[data-testid="tasks-rows"] [data-testid^="tasks-row-"][data-status]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid')!.slice(10)))
    const currentRow = () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-testid="tasks-rows"] [aria-current="true"]')
            ?.getAttribute('data-testid')
            ?.slice(10) ?? null,
      )
    const listUrl = page.url()
    const rows = await rowIds()
    // a row in the middle of the list, then "Next" again and again: the rows below it, one after another
    await byId(`tasks-row-${rows[10]}`).click()
    const walked = [await currentRow()]
    for (let step = 0; step < 5; step++) {
      await settle()
      if (step === 2) await byId('tasks-status-done').click()
      await byId('tasks-next').click()
      walked.push(await currentRow())
    }
    await settle()
    report('"Next open task" goes down the list row by row', rows.slice(10, 16), walked)
    report('the list keeps its order while the map moves and a task is done', rows, await rowIds())
    await page.screenshot({ path: join(SHOTS, 'tasks-order.png') })
    // back over the same tasks, the done one too
    const back3 = []
    for (let step = 0; step < 3; step++) {
      await byId('tasks-previous').click()
      back3.push(await currentRow())
    }
    report(
      '"Previous" goes back over them, the done one too',
      rows.slice(12, 15).toReversed(),
      back3,
    )
    await settle()
    // the list starts with the task nearest to the middle of the map when it is sorted again
    await byId(`tasks-row-${rows.at(-1)}`).click()
    await settle()
    await byId('tasks-list-menu').click()
    await byId('tasks-sort-here').click()
    const sorted = await rowIds()
    report('"Sort again from here" starts the list at the task in view', rows.at(-1), sorted[0])
    report('and keeps every task', rows.toSorted(), sorted.toSorted())
    await page.goto(listUrl)
    await page.reload()
    await ready()
    await byId('tasks-view').waitFor({ timeout: 15_000 })
    report('after a reload at the same place the order is the same', rows, await rowIds())

    // the first task: a way with options; find one that is not applied yet
    const file = await (await fetch(TASKS_URL)).json()
    type Option = { id: string; set?: Record<string, string>; remove?: string[] }
    type Feature = { properties: { task_id: string; osm?: string[]; options?: Option[] } }
    const features = file.features as Feature[]
    const first = features[0]!.properties
    const wayId = first.osm![0]!.replace('way/', 'w')
    await byId(`tasks-row-${first.task_id}`).click()
    await settle()
    const selected = await page.evaluate(() => new URL(location.href).searchParams.get('id'))
    report('a row selects the way of its task', true, JSON.stringify(selected).includes(wayId))
    // the inspector only points to the task; the task itself is in the dock beside the list
    await byId('tasks-section').waitFor({ timeout: 5_000 })
    report(
      'the inspector points to the task, the dock shows it',
      [1, 0, 1],
      [
        await byId(`tasks-hint-${first.task_id}`).count(),
        await byId('tasks-section')
          .locator(`[data-testid="tasks-content-${first.task_id}"]`)
          .count(),
        await byId('tasks-detail')
          .locator(`[data-testid="tasks-content-${first.task_id}"]`)
          .count(),
      ],
    )
    // a click elsewhere on the map: the task stays, and "Select its feature" brings its way back
    await page.evaluate(() => window.__maid.engine.setSelected([]))
    await settle()
    const kept = await byId('tasks-detail')
      .locator(`[data-testid="tasks-content-${first.task_id}"]`)
      .count()
    await byId('tasks-show').click()
    await settle()
    const back = await page.evaluate(() => new URL(location.href).searchParams.get('id'))
    report(
      'the task stays without a selection, and its button selects the way again',
      [1, true],
      [kept, JSON.stringify(back).includes(wayId)],
    )

    // --- the hint on other ways while one task is worked on ---
    const taskWays = features
      .filter((f) => f.properties.osm?.[0]?.startsWith('way/'))
      .map((f) => ({ task: f.properties.task_id, id: f.properties.osm![0]!.replace('way/', 'w') }))
    const [other, plain] = await page.evaluate(
      ({ taskWays, wayId }) => {
        const { engine, editor } = window.__maid
        const isRoad = (id: string) => engine.entity(id)?.tags.highway !== undefined
        const other = taskWays.find(({ id }) => id !== wayId && isRoad(id))!
        const ofTasks = new Set(taskWays.map(({ id }) => id))
        // a road beside it without a task
        const { graph } = editor.history.staging
        const { nodes } = graph.hasEntity(other.id) as unknown as { nodes: string[] }
        const plain = nodes
          .flatMap((node) => graph.parentWays(graph.entity(node)))
          .map((way) => way.id)
          .find((id) => !ofTasks.has(id) && isRoad(id))
        return [other, plain] as const
      },
      { taskWays, wayId },
    )
    const selectOnMap = async (ids: string[]) => {
      await page.evaluate((ids) => window.__maid.engine.setSelected(ids), ids)
      await settle()
    }
    const hintText = async () =>
      (await byId('tasks-section').count())
        ? ((await byId('tasks-section').locator('p').first().textContent()) ?? '').trim()
        : null
    report('the hint names the current task', 'Belongs to the current task', await hintText())
    await selectOnMap([other.id])
    report(
      'a way of another task has the hint, and the current task stays',
      ['Belongs to a task', 1, first.task_id],
      [await hintText(), await byId(`tasks-hint-${other.task}`).count(), await currentRow()],
    )
    await page.screenshot({ path: join(SHOTS, 'tasks-hint.png') })
    await selectOnMap([wayId, other.id])
    report('two ways of two tasks have it too', 'Tasks of the selection: 2', await hintText())
    await page.screenshot({ path: join(SHOTS, 'tasks-hint-several.png') })
    if (plain) await selectOnMap([plain])
    report('a way without a task has none', [true, null], [plain !== undefined, await hintText()])
    await selectOnMap([other.id])
    await byId(`tasks-hint-open-${other.task}`).click()
    report('a click on the hint opens its task', other.task, await currentRow())
    // a list that opens after the way was selected, as the kept one does on a reload
    let letThrough = () => {}
    const held = new Promise<void>((resolve) => (letThrough = resolve))
    await page.route(TASKS_URL, async (route) => {
      await held
      await route.continue()
    })
    await page.reload()
    await ready()
    await settle()
    const early = await hintText()
    letThrough()
    await byId('tasks-head').waitFor({ timeout: 15_000 })
    await byId('tasks-section')
      .waitFor({ timeout: 5_000 })
      .catch(() => undefined)
    report(
      'the hint comes when the list opens after the selection',
      [null, 1],
      [early, await byId(`tasks-hint-${other.task}`).count()],
    )
    await page.unroute(TASKS_URL)
    await byId(`tasks-row-${first.task_id}`).click()
    await settle()

    const before = await tags(wayId)
    const option = first.options!.find(
      (o) =>
        Object.entries(o.set ?? {}).some(([k, v]) => before[k] !== v) ||
        (o.remove ?? []).some((k) => k in before),
    )!
    report(
      'each option shows a diff and an Apply button',
      first.options!.length,
      await page.locator('[data-testid^="tasks-apply-"], [data-testid^="tasks-applied-"]').count(),
    )
    const undoBefore = await undoLabel()
    await byId(`tasks-apply-${option.id}`).click()
    await settle()
    const after = await tags(wayId)
    report(
      "Apply sets the option's tags",
      true,
      Object.entries(option.set ?? {}).every(([k, v]) => after[k] === v) &&
        (option.remove ?? []).every((k) => !(k in after)),
    )
    report('Apply is one undo step', true, (await undoLabel()) !== undoBefore)
    report('the applied task is done', 1, await count('done'))

    // a second task: ignored
    const second = features[1]!.properties
    await byId(`tasks-row-${second.task_id}`).click()
    await settle()
    await page
      .locator(`[data-testid="tasks-status-ignored"][data-task-id="${second.task_id}"]`)
      .first()
      .click()
    report('"Ignore" counts the task as ignored', 1, await count('ignored'))

    // a reload: the list comes from the URL again, with every task open (nothing is kept under automation)
    await page.reload()
    await ready()
    await byId('tasks-view').waitFor({ timeout: 15_000 })

    // the edit journal offers the applied tags of before the reload: they are not the task's business here
    const discard = page.getByRole('button', { name: 'Discard them' })
    await discard.waitFor({ timeout: 5_000 }).catch(() => undefined)
    if (await discard.count()) await discard.click()
    const dialogs = await page
      .locator('[data-testid$="-dialog"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    report('no task dialog after the reload', [], dialogs)

    // --- undo, on a fresh page: the applied tags were not saved, so undo the edit of this session instead ---
    await byId(`tasks-row-${first.task_id}`).click()
    await settle()
    const tagsBefore = await tags(wayId)
    const again = byId(`tasks-apply-${option.id}`)
    report('after the discarded edits the option can be applied again', 1, await again.count())
    if (await again.count()) {
      await again.click()
      await settle()
      await page.keyboard.press('ControlOrMeta+z')
      await settle()
      report('undo takes the applied tags back', tagsBefore, await tags(wayId))
    }

    // --- create and delete ---
    const deleteRef = features[3]!.properties.osm![0]!
    const deleteId = deleteRef.replace('node/', 'n')
    const editFile = {
      type: 'FeatureCollection',
      maid_tasks: {
        version: 1,
        list_id: 'check-create-delete',
        title: 'Create and delete',
        description: '',
      },
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [13.4, 52.389] },
          properties: {
            task_id: 'add',
            title: 'Add a bench',
            description: '',
            options: [
              { id: 'bench', label: 'Add the bench', action: 'create', set: { amenity: 'bench' } },
            ],
          },
        },
        {
          type: 'Feature',
          geometry: (file.features as { geometry: unknown }[])[3]!.geometry,
          properties: {
            task_id: 'remove',
            title: 'Delete the node',
            description: '',
            osm: [deleteRef],
            options: [{ id: 'gone', label: 'It is gone', action: 'delete' }],
          },
        },
      ],
    }
    await page.route(EDIT_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/geo+json',
        body: JSON.stringify(editFile),
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    const editUrl = new URL(page.url())
    editUrl.searchParams.set('tasks', EDIT_URL)
    editUrl.searchParams.delete('id')
    await page.goto(editUrl.toString())
    await ready()
    await byId('tasks-view').waitFor({ timeout: 15_000 })
    const discardEdit = page.getByRole('button', { name: 'Discard them' })
    await discardEdit.waitFor({ timeout: 3_000 }).catch(() => undefined)
    if (await discardEdit.count()) await discardEdit.click()
    await byId('tasks-row-add').click()
    await settle()
    await byId('tasks-apply-bench').click()
    await settle()
    // the edits of this page: only the new node
    const created = await page.evaluate(() => {
      const entity = window.__maid.editor.history
        .difference()
        .created()
        .find((each) => each.tags.amenity === 'bench')
      return entity
        ? { id: entity.id, tags: { ...entity.tags }, loc: (entity as { loc?: number[] }).loc }
        : null
    })
    report(
      '"create" adds a node with the tags at the task\'s point',
      { tags: { amenity: 'bench' }, loc: [13.4, 52.389] },
      created && { tags: created.tags, loc: created.loc },
    )
    report('the create task is done', 1, await count('done'))
    await page.keyboard.press('ControlOrMeta+z')
    await settle()
    const createdAfterUndo = await page.evaluate(
      (id) => window.__maid.editor.history.staging.graph.hasEntity(id) !== undefined,
      created?.id ?? '',
    )
    report(
      'undo removes the new node and reopens the task',
      [false, 0],
      [createdAfterUndo, await count('done')],
    )

    await byId('tasks-row-remove').click()
    await settle()
    await page.waitForFunction(
      (id) => window.__maid.editor.history.staging.graph.hasEntity(id) !== undefined,
      deleteId,
      { timeout: 10_000 },
    )
    await byId('tasks-apply-gone').click()
    await settle()
    const exists = () =>
      page.evaluate(
        (id) => window.__maid.editor.history.staging.graph.hasEntity(id) !== undefined,
        deleteId,
      )
    report(
      '"delete" deletes the task\'s node, and the task is done',
      [false, 1],
      [await exists(), await count('done')],
    )
    await page.keyboard.press('ControlOrMeta+z')
    await settle()
    report(
      'undo brings the node back and reopens the task',
      [true, 0],
      [await exists(), await count('done')],
    )

    // --- tasks whose way is not in OSM ---
    // along a street of the small scene, so the map loads its place first
    const street = {
      type: 'LineString',
      coordinates: [
        [13.3986378, 52.3866848],
        [13.3986777, 52.3864576],
      ],
    }
    const goneTask = (id: string, way: string) => ({
      type: 'Feature',
      geometry: street,
      properties: {
        task_id: id,
        title: `Way ${way}`,
        description: '',
        osm: [`way/${way}`],
        options: [{ id: 'fix', label: 'Fix', set: { surface: 'asphalt' } }],
      },
    })
    const goneFile = {
      type: 'FeatureCollection',
      maid_tasks: { version: 1, list_id: 'check-gone', title: 'Gone', description: '' },
      features: [
        goneTask('deleted', '9900000001'),
        goneTask('unknown', '9900000002'),
        goneTask('failing', '9900000003'),
      ],
    }
    await page.route(GONE_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/geo+json',
        body: JSON.stringify(goneFile),
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    let failingStatus = 503
    await page.route('**/api/0.6/way/9900000003/full.json', (route) =>
      route.fulfill({
        status: failingStatus,
        body: 'mock failure',
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    const goneUrl = new URL(page.url())
    goneUrl.searchParams.set('tasks', GONE_URL)
    goneUrl.searchParams.delete('id')
    await page.goto(goneUrl.toString())
    await ready()
    await byId('tasks-view').waitFor({ timeout: 15_000 })
    const absenceKind = async (id: string) => {
      const line = byId(`tasks-absence-${id}`)
      await page
        .waitForFunction(
          (testId) => {
            const kind = document
              .querySelector(`[data-testid="${testId}"]`)
              ?.getAttribute('data-kind')
            return kind !== undefined && kind !== null && kind !== 'checking'
          },
          `tasks-absence-${id}`,
          { timeout: 15_000 },
        )
        .catch(() => undefined)
      return (await line.count()) ? line.getAttribute('data-kind') : null
    }
    await byId('tasks-row-deleted').click()
    report('a deleted way says so', 'deleted', await absenceKind('w9900000001'))
    report(
      'with who deleted it, and a link to its history',
      [true, 'https://www.openstreetmap.org/way/9900000001/history'],
      [
        ((await byId('tasks-absence-by-w9900000001').textContent()) ?? '').includes(
          'mock-remapper',
        ),
        await byId('tasks-absence-history-w9900000001').getAttribute('href'),
      ],
    )
    report(
      'its row is marked as deleted',
      'deleted',
      await byId('tasks-row-deleted')
        .locator('[data-testid="tasks-row-absence"]')
        .getAttribute('data-kind'),
    )
    await byId('tasks-absence-ignore').click()
    report('"Ignore task" ignores it', 1, await count('ignored'))
    await byId('tasks-row-unknown').click()
    report('a way that is nowhere is "not found"', 'not-found', await absenceKind('w9900000002'))
    await byId('tasks-row-failing').click()
    report('a failed load says so, with "Try again"', 'failed', await absenceKind('w9900000003'))
    failingStatus = 404
    await byId('tasks-absence-retry-w9900000003').click()
    report('"Try again" asks again', 'not-found', await absenceKind('w9900000003'))

    // --- many photos leave room for the title ---
    const photos = syntheticTasks(2, 7)
    photos.features[0]!.properties = {
      ...photos.features[0]!.properties,
      title: 'Check the speed: OSM 20, city 30, the sign at the corner is missing',
      links: ['https://www.openstreetmap.org/way/1'],
      mapillary: Array.from({ length: 20 }, (_, i) => `${1000 + i}`),
    }
    await page.route(PHOTOS_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/geo+json',
        body: JSON.stringify(photos),
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    const photosUrl = new URL(page.url())
    photosUrl.searchParams.set('tasks', PHOTOS_URL)
    await page.goto(photosUrl.toString())
    await ready()
    await byId(`tasks-row-${photos.features[0]!.properties.task_id}`).click()
    await settle()
    const heading = () =>
      byId('tasks-current').evaluate((detail) => {
        const header = detail.querySelector('header')!
        return {
          links: header.querySelectorAll('a').length,
          titleWide: header.querySelector('h3')!.getBoundingClientRect().width > 190,
          inside: header.scrollWidth <= header.clientWidth,
        }
      })
    const roomy = { titleWide: true, inside: true }
    report('20 photos fold behind a button', { links: 3, ...roomy }, await heading())
    await page.screenshot({ path: join(SHOTS, 'tasks-photos-folded.png') })
    await byId('tasks-links-more').click()
    report('the button shows all of them', { links: 21, ...roomy }, await heading())
    await page.screenshot({ path: join(SHOTS, 'tasks-photos-open.png') })
    await page.setViewportSize({ width: 800, height: 900 })
    await settle()
    report('also in a narrow window', { links: 21, ...roomy }, await heading())
    await page.screenshot({ path: join(SHOTS, 'tasks-photos-narrow.png') })
    await page.setViewportSize({ width: 1600, height: 1000 })

    // --- performance: 20 000 tasks ---
    const big = JSON.stringify(syntheticTasks(20_000, 7))
    await page.route(BIG_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/geo+json',
        body: big,
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    const url = new URL(page.url())
    url.searchParams.set('tasks', BIG_URL)
    const start = Date.now()
    await page.goto(url.toString())
    await page.waitForFunction(
      () =>
        Number(
          document
            .querySelector('[data-testid="tasks-count-open"]')
            ?.textContent?.replace(/\D/g, ''),
        ) > 19_000,
      undefined,
      { timeout: 60_000 },
    )
    timings.load20000Ms = Date.now() - start
    await ready()
    report(
      '20 000 tasks load',
      true,
      (await count('open')) +
        (await count('done')) +
        (await count('ignored')) +
        (await count('skipped')) ===
        20_000,
    )
    const row = page.locator('[data-testid^="tasks-row-"]').first()
    await row.click()
    await settle()
    // measured in the page: from the click event to the frame that shows the new count
    timings.statusClick20000Ms = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const counter = document.querySelector('[data-testid="tasks-count-done"]')!
          const before = counter.textContent
          const button = document.querySelector<HTMLButtonElement>(
            '[data-testid="tasks-status-done"]:not([disabled])',
          )!
          const start = performance.now()
          const poll = () => {
            if (counter.textContent !== before) resolve(Math.round(performance.now() - start))
            else requestAnimationFrame(poll)
          }
          button.click()
          requestAnimationFrame(poll)
        }),
    )
  },
  `tasks=${encodeURIComponent(TASKS_URL)}`,
)

mkdirSync(join(import.meta.dir, '../../reports'), { recursive: true })
writeFileSync(REPORT, `${JSON.stringify({ at: new Date().toISOString(), ...timings }, null, 2)}\n`)
console.log(`timings: ${JSON.stringify(timings)} -> ${REPORT}`)
process.exit(code)
