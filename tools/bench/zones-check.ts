/**
 * Maid Zones (`--app zones`, `lens=traffic-sign-zones`, scene `zones`, the made-up cases of tools/fixtures/zones.ts):
 * every case way is drawn in the role the fixture script expects, nothing for the street in no zone; the app's filters
 * hide the footway and keep the main road and the building read-only; the section of the Rixdorf case asks nothing;
 * on the gap G1 "Part of the zone" turns it into a street of the tempo zone, undo makes it a gap again, and "Its own sign
 * in the zone" waits for a speed; the sign O1 gets the zone around it.
 * A screenshot of the scene goes to `reports/zones/`.
 *
 *   bun tools/bench/zones-check.ts zones --app zones
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure. Expected: 44 `ok` lines.
 */
import { mkdirSync } from 'node:fs'
import { ZONE_SOURCE } from '../../packages/module-traffic-sign-zones/src/layers.ts'
import { ZONE_CASES } from '../fixtures/zones'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'zones'
const OUT = 'reports/zones'

process.exit(
  // the zone lines are the lens's drawing: no lens is switched on under automation, so the check asks for it, and it
  // keeps the app's own filters
  await runCheck(
    sceneName,
    async ({ page, report, settle, drawnIn }) => {
      mkdirSync(OUT, { recursive: true })
      /** The roles drawn now, by way name */
      const drawn = () =>
        page.evaluate((source) => {
          const { map, engine } = window.__maid
          const out: Record<string, string[]> = {}
          if (!map.getSource(source)) return out
          for (const feature of map.querySourceFeatures(source)) {
            const p = feature.properties as Record<string, string | undefined>
            if (p.wayId === undefined || p.role === undefined) continue
            const name = engine.data.way(p.wayId)?.tags.name ?? p.wayId
            const list = (out[name] ??= [])
            if (!list.includes(p.role)) list.push(p.role)
          }
          return out
        }, ZONE_SOURCE) as Promise<Record<string, string[]>>
      const idOf = (name: string) =>
        page.evaluate((name) => {
          const graph = window.__maid.editor.history.staging.graph
          for (const entity of graph.base.entities.values())
            if (entity?.tags?.name === name) return entity.id as string
          return undefined
        }, name) as Promise<string | undefined>

      await settle()
      await page.screenshot({ path: `${OUT}/zones.png` })
      const roles = await drawn()
      for (const item of ZONE_CASES)
        report(
          `${item.id}: drawn as ${item.role}`,
          item.role === 'none' ? [] : [item.role],
          roles[item.id] ?? [],
        )

      // the app's filters: the footway hidden, the main road and the building read-only, a street of a zone editable
      const states = (await page.evaluate(() => {
        const { engine, editor } = window.__maid
        const graph = editor.history.staging.graph
        const find = (test: (tags: Record<string, string>) => boolean) => {
          for (const entity of graph.base.entities.values())
            if (entity?.type === 'way' && test(entity.tags)) return entity.id as string
          return ''
        }
        const footway = find((t) => t.highway === 'footway')
        const primary = find((t) => t.highway === 'primary')
        const building = find((t) => t.building !== undefined)
        const street = find((t) => t.name === 'G1')
        const service = find((t) => t.name === 'S2')
        const driveway = find((t) => t.name === 'S3')
        return {
          service: engine.isReadOnly(service),
          driveway: engine.isReadOnly(driveway),
          footway,
          primary: engine.isReadOnly(primary),
          building: engine.isReadOnly(building),
          street: engine.isReadOnly(street),
        }
      })) as Record<string, unknown>
      const footway = String(states.footway)
      report('filters: the footway is hidden', [], (await drawnIn([footway]))[footway] ?? [])
      report('filters: the main road is read-only', true, states.primary)
      report('filters: the building is read-only', true, states.building)
      report('filters: a street of a zone is editable', false, states.street)
      report('filters: a public service road is editable', false, states.service)
      report('filters: a driveway is read-only', true, states.driveway)

      const sidebar = page.getByRole('complementary')
      const choose = async (name: string) => {
        const id = (await idOf(name))!
        await page.evaluate((id) => window.__bench.select(id), id)
        await settle()
        return id
      }
      const tagsOf = (id: string) =>
        page.evaluate(
          (id) => window.__maid.editor.history.staging.graph.hasEntity(id)?.tags,
          id,
        ) as Promise<Record<string, string>>
      const speedTags = async (id: string) => {
        const tags = await tagsOf(id)
        return ['maxspeed', 'maxspeed:type', 'zone:maxspeed'].map((key) => tags[key] ?? '')
      }
      const card = (kind: string) => sidebar.getByTestId(`zones-fix-${kind}`)
      const applyOf = (kind: string) => card(kind).getByRole('button', { name: 'Apply' })

      // Rixdorf: the zone is tagged two ways, but the street says what holds on it
      await choose('M1')
      report(
        'M1: in the tempo zone, nothing to add',
        [true, 0],
        [
          await sidebar.getByText(/Role: Tempo zone/).isVisible(),
          await sidebar.getByTestId(/^zones-fix-/).count(),
        ],
      )

      // the gap G1: "Part of the zone" adds maxspeed and maxspeed:type, the line turns blue; undo makes it a gap again
      const g1 = await choose('G1')
      report(
        'G1: the section says it is a gap',
        true,
        await sidebar.getByText(/Role: Gap/).isVisible(),
      )
      await page.screenshot({ path: `${OUT}/section-gap.png` })
      await applyOf('join').click()
      await settle()
      report('G1: the kind of limit added', ['30', 'DE:zone30', ''], await speedTags(g1))
      report('G1: drawn as a street of the tempo zone', ['speed'], (await drawn()).G1 ?? [])
      await page.evaluate(() => window.__maid.engine.undo())
      await settle()
      report('undo: G1 is a gap again', ['gap'], (await drawn()).G1 ?? [])

      // its own sign: the speed is picked in the card, "Apply" waits for it
      await choose('G1')
      report('G1: its own sign waits for a speed', true, await applyOf('sign').isDisabled())
      await card('sign').getByRole('radio', { name: '10' }).click()
      await page.screenshot({ path: `${OUT}/section-sign.png` })
      await applyOf('sign').click()
      await settle()
      report('G1: the sign with the zone around it', ['10', 'sign', 'DE:30'], await speedTags(g1))
      report(
        'G1: an exception in the zone, nothing to add',
        [true, 0],
        [
          await sidebar.getByText('Role: Exception in the Tempo 30 zone').isVisible(),
          await sidebar.getByTestId(/^zones-fix-/).count(),
        ],
      )
      await page.evaluate(() => window.__maid.engine.undo())
      await settle()

      const o1 = await choose('O1')
      await applyOf('around').click()
      await settle()
      report('O1: the sign stays, the zone is added', ['50', 'sign', 'DE:30'], await speedTags(o1))
      await page.evaluate(() => window.__maid.engine.undo())
      await settle()

      // the speed limit field edits the kind of limit next to the zone hints
      const z3 = (await idOf('Z3'))!
      await page.evaluate((id) => window.__bench.select(id), z3)
      await settle()
      report(
        'Z3: the speed limit field names the zone of source:maxspeed',
        true,
        await sidebar.getByText('Kind of limit').first().isVisible(),
      )

      // Maid standard hides the lines, the lens shows them again
      await page.evaluate(() => window.__bench.select(null))
      const url = new URL(page.url())
      url.searchParams.set('lens', 'none')
      await page.goto(url.toString())
      await page.waitForFunction(() => window.__bench !== undefined)
      await page.evaluate(() => window.__bench.ready())
      await settle()
      report('Maid standard: no zone lines', 0, Object.keys(await drawn()).length)
    },
    'lens=traffic-sign-zones',
    false,
    [],
    true,
  ),
)
