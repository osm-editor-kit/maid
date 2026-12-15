/**
 * Task statuses across a save: a task list from `?tasks=`, saved against the mock's upload trial (`?mockUpload=1`,
 * tools/mock-osm-api/upload-trial.ts; nothing is stored, no request to a server). Before 2026-12 an upload set every
 * task Apply had made done back to open (the history reset was followed like an undo).
 *
 * - Apply on the first task (done), Ignore on the second;
 * - Save and upload: the upload goes through, nothing is left to save;
 * - after the upload and after the map loaded again (2.5 s): the first task is still done, the second still ignored;
 * - undo after the save does not reopen the task.
 *
 * The browser's storage is off under automation (`isAutomated`), so what is kept for the next visit is covered by
 * `packages/module-tasks/src/history.test.ts` and `local.test.ts`.
 *
 *   bun tools/bench/tasks-save-check.ts [scene] [--app maid]
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure.
 */
import { PORTS } from '../ports'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'
const MOCK = `http://localhost:${PORTS.mockApi}`
const TASKS_URL = `${MOCK}/tasks/small.tasks.geojson`

type Option = { id: string; set?: Record<string, string>; remove?: string[] }
type Feature = { properties: { task_id: string; osm?: string[]; options?: Option[] } }

const code = await runCheck(
  sceneName,
  async ({ page, report, settle }) => {
    const byId = (id: string) => page.getByTestId(id)
    const count = async (status: string) =>
      Number((await byId(`tasks-count-${status}`).textContent())?.replace(/\D/g, '') || 'NaN')
    const counts = async () => [await count('done'), await count('ignored')]
    await byId('tasks-view').waitFor({ timeout: 15_000 })

    const file = (await (await fetch(TASKS_URL)).json()) as { features: Feature[] }
    const first = file.features[0]!.properties
    const second = file.features[1]!.properties
    const wayId = first.osm![0]!.replace('way/', 'w')

    await byId(`tasks-row-${first.task_id}`).click()
    await settle()
    const before = await page.evaluate(
      (id) => ({ ...window.__maid.editor.history.staging.graph.hasEntity(id)?.tags }),
      wayId,
    )
    const option = first.options!.find(
      (o) =>
        Object.entries(o.set ?? {}).some(([k, v]) => before[k] !== v) ||
        (o.remove ?? []).some((k) => k in before),
    )!
    await byId(`tasks-apply-${option.id}`).click()
    await settle()
    await byId(`tasks-row-${second.task_id}`).click()
    await settle()
    await page
      .locator(`[data-testid="tasks-status-ignored"][data-task-id="${second.task_id}"]`)
      .first()
      .click()
    report('before the save: one done, one ignored', [1, 1], await counts())

    await page.getByRole('button', { name: /^Save/ }).first().click()
    await page.getByLabel('Changeset comment').fill('A task of the list')
    await page.getByRole('button', { name: 'Upload to the development server' }).click()
    await page.waitForFunction(() => !window.__maid.editor.history.hasChanges(), undefined, {
      timeout: 15_000,
    })
    report(
      'the upload went through: nothing left to save',
      false,
      await page.evaluate(() => window.__maid.editor.history.hasChanges()),
    )
    report('right after the upload: still one done, one ignored', [1, 1], await counts())

    // the map loads again 2.5 s after an upload (save.ts, REPLICATION_DELAY_MS)
    await page.waitForTimeout(3_500)
    await settle()
    report('after the map loaded again: still one done, one ignored', [1, 1], await counts())

    await page.keyboard.press('ControlOrMeta+z')
    await settle()
    report('undo after the save does not reopen the task', [1, 1], await counts())
  },
  `tasks=${encodeURIComponent(TASKS_URL)}&mockUpload=1`,
)
process.exit(code)
