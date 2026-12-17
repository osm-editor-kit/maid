/**
 * The side of the selected way a left/right field is about, on the map (docs/design/map-highlights.md, Field side): the
 * dashed line with arrows shows while the pointer is on the field's title, on an input or on the buttons, while the
 * dropdown is open and the pointer moves over its options, also while another field has the focus, and it goes when the
 * pointer leaves. The case of 2026-12-17: the pointer passes the TILDA section while a side has the focus, and the side
 * must still answer. Then the form fields of the sidebar: each has an id or a name, each label names a control.
 *
 *   bun tools/bench/field-sides-check.ts bicycle --app bicycle
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Writes the counts of the form fields to
 * reports/field-sides.json. Exits 1 on any failure.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { runCheck } from './check-page'

/** "R track right", a straight road with a left and a right side (tools/fixtures/bicycle.ts) */
const ROAD = 'w1000000116'

process.exit(
  await runCheck(
    process.argv[2] ?? 'bicycle',
    async ({ page, report, settle }) => {
      const select = async (id: string) => {
        await page.evaluate((id) => {
          const { map, engine } = window.__maid
          const nodes = engine.data.way(id)!.nodes
          const middle = engine.data.node(nodes[Math.floor(nodes.length / 2)]!)!.loc!
          map.jumpTo({ center: [middle[0], middle[1]], zoom: 17 })
          engine.setSelected([id])
        }, id)
        await settle()
      }
      /** The sides drawn on the map now: the arrows and the dashed line, as MapLibre rendered them */
      const drawn = async () => {
        await settle()
        return page.evaluate(() => {
          const { map } = window.__maid
          const of = (suffix: string) =>
            ['left', 'right'].filter(
              (side) =>
                map.queryRenderedFeatures({ layers: [`field-side-${side}${suffix}`] }).length > 0,
            )
          return { arrows: of(''), lines: of('-line') }
        })
      }
      const only = (...sides: string[]) => ({ arrows: sides, lines: sides })
      /**
       * Where the dashed line is on screen, seen from the way's direction: MapLibre's hit test of a line counts its
       * offset, so the line is looked for on both sides of the way's middle
       */
      const onScreen = () =>
        page.evaluate((id) => {
          const { map, engine } = window.__maid
          const nodes = engine.data
            .way(id)!
            .nodes.map((node) => map.project(engine.data.node(node)!.loc!))
          const i = Math.floor((nodes.length - 1) / 2)
          const [a, b] = [nodes[i]!, nodes[i + 1]!]
          const length = Math.hypot(b.x - a.x, b.y - a.y)
          // the right of the way's direction on screen (y grows downwards)
          const right = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
          const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          const layers = ['field-side-left-line', 'field-side-right-line']
          const [line] = map.queryRenderedFeatures({ layers })
          const off = Number(line?.properties.off ?? 0)
          const hit = (sign: number) =>
            map.queryRenderedFeatures(
              [middle.x + sign * off * right.x, middle.y + sign * off * right.y],
              { layers },
            ).length > 0
          return [hit(-1) ? 'left' : '', hit(1) ? 'right' : ''].filter(Boolean)
        }, ROAD)
      const input = (side: string) => page.locator(`[data-focus-key="cycleway:${side}"] input`)
      const title = (side: string) =>
        page.locator(`[data-side-title][data-focus-key="cycleway:${side}"]`)
      const option = (index: number) => page.locator('[role="listbox"] [role="option"]').nth(index)
      const toMap = () => page.mouse.move(1400, 700)
      const blur = () =>
        page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())

      await select(ROAD)
      await toMap()
      report('nothing at rest', only(), await drawn())

      for (const side of ['left', 'right']) {
        await title(side).locator('label').hover()
        report(`the pointer on the title over the ${side} side`, only(side), await drawn())
        await input(side).hover()
        report(`the pointer on the ${side} input`, only(side), await drawn())
        await toMap()
        report(`gone after the pointer left the ${side} side`, only(), await drawn())
      }
      await title('right').locator('button').last().hover()
      report("the pointer on the title line's buttons", only('right'), await drawn())

      await input('right').click()
      report('the dropdown is open', only('right'), await drawn())
      for (const index of [0, 2, 5]) {
        await option(index).hover()
        report(`the pointer on option ${index + 1}`, only('right'), await drawn())
      }
      await toMap()
      report('the dropdown is open, the pointer on the map', only('right'), await drawn())
      await input('left').hover()
      report('the pointer on the other side', only('left'), await drawn())
      await toMap()
      report('back to the side with the focus', only('right'), await drawn())

      // 2026-12-17: the TILDA section took the mark away when the pointer left it, and the field list, which had the
      // focus all the time, did not ask for it again: no arrows any more, whatever the pointer did
      const card = page.locator('[data-testid="tilda-section"]')
      await card.scrollIntoViewIfNeeded()
      const box = (await card.boundingBox())!
      for (let y = Math.max(box.y, 110); y < Math.min(box.y + box.height, 900); y += 15)
        await page.mouse.move(box.x + box.width / 2, y)
      await toMap()
      report(
        'the pointer passed the TILDA section, a side has the focus',
        only('right'),
        await drawn(),
      )
      await input('right').click()
      report('and the side answers to a click', only('right'), await drawn())
      report('the line is right of the way on screen', ['right'], await onScreen())
      // another lens builds every feature again and sets the selection's highlight anew: the side stays
      await page.evaluate(() => {
        const { engine } = window.__maid
        engine.setLens(engine.lens ? { ...engine.lens } : null)
      })
      report('the side stays when the lens is set again', only('right'), await drawn())
      await blur()
      await toMap()
      report('gone after the focus left', only(), await drawn())

      await page.locator('[data-field-id="name"] input').first().click()
      await toMap()
      await input('left').hover()
      report('the pointer on a side while the name has the focus', only('left'), await drawn())
      await toMap()
      report('gone again', only(), await drawn())
      await blur()

      // reversed under a resting pointer, left and right with the same value: the side turns with the way
      await page.evaluate((id) => {
        const { engine } = window.__maid
        const way = engine.data.way(id)!
        engine.setTags(id, { highway: way.tags.highway!, 'cycleway:both': 'lane' })
      }, ROAD)
      await title('left').locator('label').hover()
      await settle()
      const runsAsWay = () =>
        page.evaluate((id) => {
          const { map, engine } = window.__maid
          const lon = (node: string) => engine.data.node(node)!.loc![0]
          const nodes = engine.data.way(id)!.nodes
          const [line] = map.queryRenderedFeatures({ layers: ['field-side-left-line'] })
          if (line?.geometry.type !== 'LineString') return 'no line'
          const at = line.geometry.coordinates
          const sameWay = at.at(-1)![0]! > at[0]![0]! === lon(nodes.at(-1)!) > lon(nodes[0]!)
          return `${lon(nodes.at(-1)!) > lon(nodes[0]!) ? 'east' : 'west'}, line ${sameWay ? 'with' : 'against'} it`
        }, ROAD)
      const before = await runsAsWay()
      await page.keyboard.press('v')
      await settle()
      const after = await runsAsWay()
      report(
        'the side follows a way that is reversed',
        true,
        before !== after && after.endsWith('with it'),
      )
      report('after the reverse the line is left of the way on screen', ['left'], await onScreen())
      await page.keyboard.press('ControlOrMeta+z')
      await page.keyboard.press('ControlOrMeta+z')
      await toMap()

      // a bent way: the mark used to be left out where the way is not nearly straight in view
      await page.evaluate(async (id) => {
        const { engine, map } = window.__maid
        const node = engine.data.way(id)!.nodes[1]!
        const at = map.project(engine.data.node(node)!.loc!)
        const to = map.unproject([at.x, at.y + 160])
        await engine.moveNode(node, to.lng, to.lat)
      }, ROAD)
      await input('right').hover()
      report('a bent way shows its side too', only('right'), await drawn())
      mkdirSync('reports', { recursive: true })
      await page.screenshot({ path: 'reports/field-sides-bent.png' })
      await toMap()

      // the form fields of the sidebar, with every way of the scene selected once
      const ways = await page.evaluate(() => {
        const { map, engine } = window.__maid
        map.jumpTo({ zoom: 15 })
        return [...new Set([...engine.data.nodeWays.values()].flat())]
      })
      const found = { ways: 0, fields: 0, withoutName: 0, labels: 0, wrongLabels: 0 }
      const examples = new Set<string>()
      for (const id of ways) {
        await page.evaluate((id) => window.__maid.engine.setSelected([id]), id)
        await settle()
        const here = await page.evaluate(() => {
          const fields = [...document.querySelectorAll('input, select, textarea')]
          const labels = [...document.querySelectorAll<HTMLLabelElement>('label')]
          const nameless = fields.filter((field) => !field.id && !field.getAttribute('name'))
          const wrong = labels.filter((label) => label.htmlFor !== '' && label.control === null)
          return {
            fields: fields.length,
            withoutName: nameless.length,
            labels: labels.length,
            wrongLabels: wrong.length,
            examples: [...nameless, ...wrong].map((element) => element.outerHTML.slice(0, 120)),
          }
        })
        found.ways++
        found.fields += here.fields
        found.withoutName += here.withoutName
        found.labels += here.labels
        found.wrongLabels += here.wrongLabels
        for (const example of here.examples) examples.add(example)
      }
      writeFileSync(
        'reports/field-sides.json',
        `${JSON.stringify({ ...found, examples: [...examples].slice(0, 20) }, null, 2)}\n`,
      )
      console.log(`form fields: ${JSON.stringify(found)}, reports/field-sides.json`)
      report('every form field has an id or a name', 0, found.withoutName)
      report('every label names a control', 0, found.wrongLabels)
    },
    'lens=bike-infrastructure&display=edits',
  ),
)
