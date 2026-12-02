/**
 * Save conflict check: a save that meets a conflict is merged and uploaded again, against the mock's upload trial
 * (`?mockUpload=1`, tools/mock-osm-api/upload-trial.ts): the map is the fixture, the server has newer versions of three
 * elements (tools/mock-osm-api/conflicts/small.json), and the trial answers uploads without storing anything.
 *
 * - three edits: the toilets' `wheelchair` (the server changed it too), a tag on the bench (deleted on the server),
 *   `lit` on a footway (the server changed `surface`);
 * - the upload is answered 409: the flyout lists what was merged by itself (the toilets' `fee`, the footway's
 *   `surface`) and asks two questions; the upload button waits for the answers;
 * - "All mine" answers both, the bench's "Server" changes one; "Merge and upload" sends the second upload: the server
 *   versions, the merged tags, the bench neither changed nor deleted; the edits are saved.
 *
 *   bun tools/bench/save-conflict-check.ts [scene]
 *
 * `SAVE_CONFLICT_SHOT=<file.png>` saves a screenshot of the flyout with the questions answered.
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure.
 */
import { PORTS } from '../ports'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'
// MAID_MOCK_PORT: the mock of this checkout on another port (check-page.ts sends the app there too)
const MOCK = `http://localhost:${process.env.MAID_MOCK_PORT ?? PORTS.mockApi}`
const TOILETS = 'n364123000'
const BENCH = 'n7599871980'
const FOOTWAY = 'w25397511'

type Uploaded = { type: string; id: number; version?: number; tags: Record<string, string> }
type Upload = { create: Uploaded[]; modify: Uploaded[]; delete: Uploaded[] }
const uploads = async () => (await (await fetch(`${MOCK}/uploads`)).json()) as Upload[]

await fetch(`${MOCK}/uploads/reset`)

const code = await runCheck(
  sceneName,
  async ({ page, report }) => {
    await page.waitForFunction(
      (ids) => ids.every((id) => window.__maid.editor.history.base.graph.hasEntity(id)),
      [TOILETS, BENCH, FOOTWAY],
      { timeout: 15_000 },
    )
    // three edits, each its own undo step, as a person makes them in the tags sheet
    await page.evaluate(
      ({ TOILETS, BENCH, FOOTWAY }) => {
        const { editor, model } = window.__maid
        const tag = (id: string, tags: Record<string, string>) => {
          const entity = editor.history.staging.graph.entity(id)
          editor.history.perform(model.actionChangeTags(id, { ...entity.tags, ...tags }))
          editor.history.commit({ annotation: `Tagged ${id}`, selectedIDs: [] })
        }
        tag(TOILETS, { wheelchair: 'no' })
        tag(BENCH, { material: 'wood' })
        tag(FOOTWAY, { lit: 'no' })
      },
      { TOILETS, BENCH, FOOTWAY },
    )

    // --- the first upload meets the conflict ---
    await page.getByRole('button', { name: /^Save/ }).first().click()
    await page.getByLabel('Changeset comment').fill('Wheelchair, a bench and a lit footway')
    await page.getByRole('button', { name: 'Upload to the development server' }).click()
    const panel = page.getByTestId('save-conflict')
    await panel.waitFor({ timeout: 15_000 })
    const first = await uploads()
    report(
      'conflict: the first upload went with the loaded versions',
      22,
      first[0]?.modify.find((e) => e.id === 364123000)?.version,
    )
    const questionIds = await page
      .getByTestId('save-conflict-question')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-id')))
    report(
      'conflict: two questions, the wheelchair tag and the deleted bench',
      [`${TOILETS}:tag:wheelchair`, `${BENCH}:existence`],
      questionIds,
    )
    const notes = (await page.getByTestId('save-conflict-notes').textContent()) ?? ''
    report(
      "conflict: the toilets' fee merged by itself",
      true,
      notes.includes("node 364123000: Took the server's fee"),
    )
    report(
      "conflict: the footway's surface merged by itself",
      true,
      notes.includes("way 25397511: Took the server's surface"),
    )
    const uploadButton = page.getByRole('button', { name: 'Merge and upload' })
    report('conflict: the upload waits for the answers', true, await uploadButton.isDisabled())
    report(
      'conflict: nothing written yet (three undo steps)',
      'Tagged w25397511',
      await page.evaluate(() => window.__maid.editor.history.getUndoAnnotation()),
    )

    // --- the answers ---
    await panel.getByRole('button', { name: 'All mine' }).click()
    const pressed = () =>
      panel
        .getByRole('button', { pressed: true })
        .evaluateAll((buttons) => buttons.map((b) => b.textContent))
    report('answers: "All mine" answers both', ['Mine: no', 'Mine: kept, edited'], await pressed())
    await panel
      .getByTestId('save-conflict-question')
      .filter({ hasText: 'Deleted on one side' })
      .getByRole('button', { name: /^Server/ })
      .click()
    report('answers: the bench from the server', ['Mine: no', 'Server: deleted'], await pressed())
    report('answers: the upload can go', false, await uploadButton.isDisabled())
    const shot = process.env.SAVE_CONFLICT_SHOT
    if (shot) await page.getByRole('dialog').first().screenshot({ path: shot })

    // --- merged as one undo step and uploaded again ---
    await uploadButton.click()
    await page.waitForFunction(() => !window.__maid.editor.history.hasChanges(), undefined, {
      timeout: 15_000,
    })
    const all = await uploads()
    report('upload: two uploads in all, the second after the merge', 2, all.length)
    const second = all[1]
    const toilets = second?.modify.find((e) => e.id === 364123000)
    report(
      "upload: the toilets at the server version, with my wheelchair and the server's fee",
      { version: 23, wheelchair: 'no', fee: 'no' },
      {
        version: toilets?.version,
        wheelchair: toilets?.tags.wheelchair,
        fee: toilets?.tags.fee,
      },
    )
    const footway = second?.modify.find((e) => e.id === 25397511)
    report(
      "upload: the footway at the server version, my lit and the server's surface",
      { version: 16, lit: 'no', surface: 'paving_stones' },
      {
        version: footway?.version,
        lit: footway?.tags.lit,
        surface: footway?.tags.surface,
      },
    )
    report(
      'upload: the bench neither changed nor deleted again',
      [],
      [...(second?.modify ?? []), ...(second?.delete ?? [])]
        .filter((e) => e.id === 7599871980)
        .map((e) => e.id),
    )
    report(
      'saved: nothing left to upload',
      false,
      await page.evaluate(() => window.__maid.editor.history.hasChanges()),
    )
  },
  'mockUpload=1',
)
process.exit(code)
