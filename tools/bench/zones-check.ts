/**
 * Maid Zones (`--app zones`, `lens=traffic-sign-zones`, scene `zones`, the made-up cases of tools/fixtures/zones.ts):
 * every case way is drawn in the role the fixture script expects, nothing for the street in no zone; the app's filters
 * hide the footway and keep the main road and the building read-only; the section of the Rixdorf case asks for one way
 * of tagging; "Add to the zone" on the gap G1 turns it into a street of the tempo zone, and undo makes it a gap again.
 * A screenshot of the scene goes to `reports/zones/`.
 *
 *   bun tools/bench/zones-check.ts zones --app zones
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure. Expected: 40 `ok` lines.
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

      // Rixdorf: one zone tagged three ways, the section asks for the scheme most of it uses
      const m1 = (await idOf('M1'))!
      await page.evaluate((id) => window.__bench.select(id), m1)
      await settle()
      const sidebar = page.getByRole('complementary')
      report(
        'M1: the section asks for zone:maxspeed, the tag of 2 of the 3 connected streets',
        true,
        await sidebar
          .getByText(/2 of the 3 connected streets of this zone use zone:maxspeed=DE:…/)
          .isVisible(),
      )

      // the gap G1: "Add to the zone" adds maxspeed and zone:maxspeed, the line turns blue; undo makes it a gap again
      const g1 = (await idOf('G1'))!
      await page.evaluate((id) => window.__bench.select(id), g1)
      await settle()
      report(
        'G1: the section says it is a gap',
        true,
        await sidebar.getByText(/Role: Gap/).isVisible(),
      )
      await sidebar.getByRole('button', { name: 'Add to the zone' }).click()
      await settle()
      const tags = (await page.evaluate(
        (id) => window.__maid.editor.history.staging.graph.hasEntity(id)?.tags,
        g1,
      )) as Record<string, string>
      report(
        'G1: maxspeed and zone:maxspeed added',
        ['30', 'DE:30'],
        [tags.maxspeed, tags['zone:maxspeed']],
      )
      report('G1: drawn as a street of the tempo zone', ['speed'], (await drawn()).G1 ?? [])
      await page.evaluate(() => window.__maid.engine.undo())
      await settle()
      report('undo: G1 is a gap again', ['gap'], (await drawn()).G1 ?? [])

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
