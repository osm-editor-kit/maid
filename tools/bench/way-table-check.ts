/**
 * Way table check for Maid: the dock tab "Way table" on a selected way (way 61231309 on Müggelheimer Straße, the
 * relations scene). It checks the columns and their "Selected" mark, the state words and the ≠ mark of a differing
 * cell, "Show 3 more", a cell edit of a neighbour (one undo step), taking over the selected way's value from a
 * cell's list (one undo step), and "Highlight changes" (before → after in a cell, a removed tag as its own row). A read-only case is skipped: the table's read-only columns need a filter, which the check does not set.
 *
 *   bun tools/bench/way-table-check.ts [scene] --app bicycle
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure.
 */
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'relations'
const WAY = 'w61231309'
const TEST_VALUE = 'maidcheck'

type Column = { id: string; reversed: boolean }
type CellRead = {
  key: string
  col: string
  words: string
  mark: boolean
  dependent: boolean
}
type TableRead = { columns: Column[]; referenceMarked: boolean; states: CellRead[] }

process.exit(
  await runCheck(
    sceneName,
    async ({ page, report, settle }) => {
      await page.evaluate((id) => window.__bench.select(id), WAY)
      await settle()
      await page.getByRole('tab', { name: 'Way table' }).click()
      await settle()
      const panel = page.getByRole('tabpanel')

      /** Rows exist only in open groups: open every folded group (the toggles say aria-expanded="false") */
      const openGroups = async () => {
        for (let i = 0; i < 12; i++) {
          const folded = panel.locator('button[aria-expanded="false"][aria-label^="Show or hide"]')
          if ((await folded.count()) === 0) break
          await folded.first().click()
        }
        await settle()
      }
      await openGroups()

      /** The table as the DOM shows it: columns from the header buttons (title = way id), cells from the data attributes */
      const table = () =>
        page.evaluate((ref) => {
          const dock = document.querySelector('[role="tabpanel"]')!
          const headers = Array.from(dock.querySelectorAll('thead th[scope="col"]'))
          const columns = headers.flatMap((th) => {
            // the name is a link, the selected way's a plain text: both carry the id as their title
            const id = th.querySelector('[title]')?.getAttribute('title') ?? ''
            if (!/^[wnr]\d+$/.test(id)) return []
            return [{ id, reversed: (th.textContent ?? '').includes('⇄') }]
          })
          const referenceHeader = headers.find((th) => th.querySelector(`[title="${ref}"]`))
          const referenceMarked = (referenceHeader?.textContent ?? '').includes('Selected')
          const states = Array.from(dock.querySelectorAll('td[data-cell]')).map((td) => ({
            key: td.getAttribute('data-row-key') ?? '',
            col: td.getAttribute('data-col-id') ?? '',
            words: td.querySelector('.sr-only')?.textContent ?? '',
            // the mark is an aria-hidden span with the text of the tone: ≠ for a different value
            mark: Array.from(td.querySelectorAll('span[aria-hidden]')).some(
              (span) => span.textContent === '≠',
            ),
            dependent: (td.textContent ?? '').includes('⇄'),
          }))
          return { columns, referenceMarked, states }
        }, WAY) as Promise<TableRead>

      /** Tags of an entity in the staging graph (what the history holds, after the edits) */
      const tagsOf = (id: string) =>
        page.evaluate(
          (id) => ({ ...window.__maid.editor.history.staging.graph.hasEntity(id)!.tags }),
          id,
        ) as Promise<Record<string, string>>
      const snapshot = (ids: string[]) =>
        page.evaluate(
          (ids) =>
            Object.fromEntries(
              ids.map((id) => [
                id,
                { ...window.__maid.editor.history.staging.graph.hasEntity(id)!.tags },
              ]),
            ),
          ids,
        ) as Promise<Record<string, Record<string, string>>>
      const undoLabel = () =>
        page.evaluate(() => window.__maid.engine.undoState().undoLabel ?? null)

      // --- the columns, and the selected way marked ---
      const first = await table()
      const neighbours = first.columns.filter((column) => column.id !== WAY)
      report('the selected way is a column marked "Selected"', true, first.referenceMarked)
      report('at least one neighbour column', true, neighbours.length >= 1)

      // --- stepping to a neighbour (a click on its header) centres it: its middle, or its start for a long way ---
      const step = neighbours[0]
      if (step) {
        await panel.locator(`thead button[title="${step.id}"]`).click()
        await page.waitForTimeout(900)
        const centred = await page.evaluate((id) => {
          const { map, engine } = window.__maid
          const way = engine.data.way(id)
          const locs = (way?.nodes ?? []).flatMap((n: string) => {
            const loc = engine.data.node(n)?.loc
            return loc ? [loc] : []
          })
          if (locs.length === 0) return undefined
          const px = (lngLat: readonly [number, number]) => {
            const p = map.project([lngLat[0], lngLat[1]])
            return [p.x, p.y] as const
          }
          const middle = px([map.getCenter().lng, map.getCenter().lat])
          const west = Math.min(...locs.map((l: readonly number[]) => l[0]!))
          const east = Math.max(...locs.map((l: readonly number[]) => l[0]!))
          const south = Math.min(...locs.map((l: readonly number[]) => l[1]!))
          const north = Math.max(...locs.map((l: readonly number[]) => l[1]!))
          const boxMiddle = px([(west + east) / 2, (south + north) / 2])
          const startPoint = px([locs[0]![0]!, locs[0]![1]!])
          return {
            toMiddle: Math.hypot(middle[0] - boxMiddle[0], middle[1] - boxMiddle[1]),
            toStart: Math.hypot(middle[0] - startPoint[0], middle[1] - startPoint[1]),
          }
        }, step.id)
        report(
          'a step centres the selected way on the map (its middle, or its start for a long way)',
          true,
          centred !== undefined && (centred.toMiddle < 6 || centred.toStart < 6),
        )
        await page.evaluate((id) => window.__bench.select(id), WAY)
        await settle()
      }

      // --- the state of a cell: its words and its mark ---
      const differing = first.states.filter((state) => state.words.startsWith('Different'))
      report(
        'a differing cell says so and shows the ≠ mark',
        true,
        differing.length > 0 && differing.every((s) => s.mark),
      )
      report(
        'only a differing cell carries the ≠ mark',
        true,
        first.states
          .filter((state) => state.mark)
          .every((state) => state.words.startsWith('Different')),
      )

      // --- "Show 3 more" adds columns, when the chain stops at the limit ---
      const more = panel.getByRole('button', { name: /^Show \d+ more$/ })
      if ((await more.count()) > 0) {
        const before = (await table()).columns.length
        await more.first().click()
        await settle()
        await openGroups()
        const after = (await table()).columns.length
        // the actual is the counts, so a failure says what the table showed
        // the limit is shared by both sides: one click adds up to three to each side that stops at it
        const sides = (await panel.getByRole('button', { name: /^Show \d+ more$/ }).count()) || 1
        const grew = after > before && after - before <= 3 * sides
        if (grew) console.log('ok "Show more" adds up to three columns')
        else
          report(
            '"Show more" adds up to three columns per side',
            'more than before, at most three per side',
            `${before} -> ${after}`,
          )
      } else {
        console.log('skip show more: the chain does not stop at the limit here')
      }

      // --- a cell edit of a neighbour: the tag changes, and one undo takes it back ---
      const current = await table()
      const target = current.states.find(
        (state) =>
          state.col !== WAY &&
          !state.dependent &&
          !current.columns.find((column) => column.id === state.col)?.reversed &&
          !state.words.startsWith('Missing'),
      )
      if (!target) {
        report('a plain neighbour cell to edit', 'found', null)
      } else {
        const { key, col } = target
        const tagsBefore = await tagsOf(col)
        const cell = page.locator(`td[data-cell][data-row-key="${key}"][data-col-id="${col}"]`)
        await cell.click()
        const input = cell.locator('input')
        await input.waitFor()
        await input.fill(TEST_VALUE)
        await input.press('Enter')
        await settle()
        report('the edit writes the tag on the neighbour', TEST_VALUE, (await tagsOf(col))[key])
        const label = (await undoLabel()) ?? ''
        report(
          'the edit is one named undo step',
          true,
          label.startsWith('Changed ') && label.includes(key),
        )
        await page.evaluate(() => window.__maid.engine.undo())
        await settle()
        report('one undo restores the neighbour exactly', tagsBefore, await tagsOf(col))
      }

      // --- taking over: a differing neighbour cell offers the selected way's value, one undo step ---
      {
        const current = await table()
        const target = current.states.find(
          (state) =>
            state.col !== WAY &&
            !state.dependent &&
            !current.columns.find((column) => column.id === state.col)?.reversed &&
            state.words.startsWith('Different') &&
            // the chain follows these keys: a change to one can drop the column from the table
            !['name', 'ref', 'highway', 'railway', 'waterway', 'building'].includes(state.key),
        )
        if (!target) {
          report('a differing neighbour cell to take a value into', 'found', null)
        } else {
          const { key, col } = target
          const reference = (await tagsOf(WAY))[key]
          const tagsBefore = await tagsOf(col)
          const cell = page.locator(`td[data-cell][data-row-key="${key}"][data-col-id="${col}"]`)
          await cell.click()
          const option = page.getByRole('option', { name: `Use ${reference}`, exact: true })
          report(
            `the cell offers "Use ${reference}" from the selected way`,
            1,
            await option.count(),
          )
          await option.click()
          await settle()
          report(
            'taking over writes the value on the neighbour',
            reference,
            (await tagsOf(col))[key],
          )
          const label = (await undoLabel()) ?? ''
          report(
            'taking over is one named undo step',
            true,
            label.startsWith('Changed ') && label.includes(key),
          )
          await page.evaluate(() => window.__maid.engine.undo())
          await settle()
          report('one undo restores the neighbour exactly', tagsBefore, await tagsOf(col))
        }
      }

      // --- "Highlight changes": a changed value shows before → after, a removed tag stays as its own row ---
      {
        const current = await table()
        const plain = current.states.filter(
          (state) =>
            state.col !== WAY &&
            !state.dependent &&
            !current.columns.find((column) => column.id === state.col)?.reversed &&
            !state.words.startsWith('Missing') &&
            !state.words.startsWith('Not set') &&
            // the chain follows these keys: a change to one can drop the column from the table
            !['name', 'ref', 'highway', 'railway', 'waterway', 'building'].includes(state.key),
        )
        const changeTarget = plain[0]
        // a key that only this one column has, so that removing it leaves a row only the change shows
        const removeTarget = plain.find(
          (state) =>
            state.col !== changeTarget?.col &&
            state.key !== changeTarget?.key &&
            current.states.filter((other) => other.key === state.key && other.words !== 'Not set')
              .length === 1,
        )
        if (!changeTarget || !removeTarget) {
          report('two plain neighbour cells to change and remove', 'found', {
            changeTarget,
            removeTarget,
          })
        } else {
          const ids = current.columns.map((column) => column.id)
          const before = await snapshot(ids)
          const oldValue = before[changeTarget.col]?.[changeTarget.key] ?? ''
          const removedValue = before[removeTarget.col]?.[removeTarget.key] ?? ''
          const changeCell = page.locator(
            `td[data-cell][data-row-key="${changeTarget.key}"][data-col-id="${changeTarget.col}"]`,
          )
          await changeCell.click()
          const input = changeCell.locator('input')
          await input.waitFor()
          await input.fill(TEST_VALUE)
          await input.press('Enter')
          await settle()
          const removeCell = page.locator(
            `td[data-cell][data-row-key="${removeTarget.key}"][data-col-id="${removeTarget.col}"]`,
          )
          await removeCell.focus()
          await removeCell.press('Delete')
          await settle()
          const toggle = panel.getByRole('radio', { name: 'Highlight changes' })
          const normal = panel.getByRole('radio', { name: 'Normal' })
          report(
            'the "Highlight changes" toggle is off at first',
            'false',
            await toggle.getAttribute('aria-checked'),
          )
          const rowGoneBefore = (await table()).states.every(
            (state) => state.key !== removeTarget.key,
          )
          report('without the toggle the removed key has no row', true, rowGoneBefore)
          await toggle.click()
          await settle()
          await openGroups()
          report('"Highlight changes" is chosen', 'true', await toggle.getAttribute('aria-checked'))
          report(
            'the toggle switches the map to its edits display too (G)',
            'edits',
            await page.evaluate(() => window.__maid.engine.display),
          )
          const shown = await table()
          const changed = shown.states.find(
            (state) => state.key === changeTarget.key && state.col === changeTarget.col,
          )
          report(
            'a changed cell says before and after',
            `Changed from ${oldValue} to ${TEST_VALUE}`,
            changed?.words,
          )
          const removed = shown.states.find(
            (state) => state.key === removeTarget.key && state.col === removeTarget.col,
          )
          report(
            'a removed tag is a row again, its cell says what was removed',
            `Removed: ${removedValue}`,
            removed?.words,
          )
          const marks = await page
            .locator(
              `td[data-cell][data-row-key="${changeTarget.key}"][data-col-id="${changeTarget.col}"]`,
            )
            .evaluate((td) => ({
              del: td.querySelector('del')?.textContent,
              ins: td.querySelector('ins')?.textContent,
            }))
          report(
            'the changed cell strikes the old value through and shows the new one',
            { del: oldValue, ins: TEST_VALUE },
            marks,
          )
          await normal.click()
          await settle()
          report('"Normal" turns it off again', 'false', await toggle.getAttribute('aria-checked'))
          report(
            'and the map back to its normal look',
            'normal',
            await page.evaluate(() => window.__maid.engine.display),
          )
          // the map's key G switches the table as well
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
          await page.keyboard.press('g')
          await settle()
          report(
            'the key G chooses the table\'s "Highlight changes"',
            'true',
            await toggle.getAttribute('aria-checked'),
          )
          await page.keyboard.press('g')
          await settle()
          report(
            'a second G goes back to "Normal"',
            'false',
            await toggle.getAttribute('aria-checked'),
          )
          await page.evaluate(() => window.__maid.engine.undo())
          await page.evaluate(() => window.__maid.engine.undo())
          await settle()
          report('two undos restore both ways', before, await snapshot(ids))
        }
      }
    },
    '',
    false,
  ),
)
