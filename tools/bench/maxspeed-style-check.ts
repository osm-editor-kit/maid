/**
 * The max speed lens (`lens=maxspeed`, module-lenses) on the scene `relations` (Köpenick): 20 and 30 in their own colours,
 * the clock on roads with a conditional limit and only there, no clock without the lens, the legend. Screenshots go to
 * `reports/maxspeed-style/`.
 *
 *   bun tools/bench/maxspeed-style-check.ts relations
 *
 * Prints one line per check: `ok <check>`, or `FAIL <check>`. Exits 1 on any failure.
 */
import { mkdirSync } from 'node:fs'
import { maxspeedLens } from '../../packages/module-lenses/src/builtin'
import { runCheck } from './check-page'

const OUT = 'reports/maxspeed-style'
const colourOf = (value: string) =>
  maxspeedLens.rules.find((rule) => [rule.match.maxspeed].flat().includes(value))?.color

/** Ways of the fixture: what they are, the way, the colour and whether a clock is on them */
const WAYS = [
  { what: 'maxspeed=20', id: 'w148614180', colour: colourOf('20'), clock: false },
  {
    what: '30, backward conditional',
    id: 'w52036179',
    colour: colourOf('30'),
    clock: true,
  },
  { what: '50, conditional', id: 'w37850319', colour: colourOf('50'), clock: true },
  { what: '50, conditional, oneway', id: 'w283006419', colour: colourOf('50'), clock: true },
]

process.exit(
  await runCheck(
    process.argv[2] ?? 'relations',
    async ({ page, report, settle }) => {
      mkdirSync(OUT, { recursive: true })
      /** The line's colour and whether the map draws a clock on it, with the map on the way's middle */
      const look = async (id: string) => {
        await page.evaluate((id) => {
          const { map, engine } = window.__maid
          const nodes = engine.data.way(id)!.nodes
          const { loc } = engine.data.node(nodes[nodes.length >> 1]!)!
          map.jumpTo({ center: loc as [number, number], zoom: 17 })
        }, id)
        await settle()
        return page.evaluate((id) => {
          const { map } = window.__maid
          const line = map.querySourceFeatures('osm-lines').find((f) => f.id === id)
          const clocks = map.queryRenderedFeatures({ layers: ['line-mark-centre', 'line-mark'] })
          return { colour: line?.properties.sc, clock: clocks.some((f) => f.id === id) }
        }, id)
      }
      for (const way of WAYS) {
        const { colour, clock } = await look(way.id)
        report(`${way.what}: its colour`, way.colour, colour)
        report(`${way.what}: ${way.clock ? 'a clock' : 'no clock'}`, way.clock, clock)
      }

      // the old town (20) beside Müggelheimer Straße (50, at night 30)
      await page.evaluate(() => {
        window.__maid.map.jumpTo({ center: [13.5797, 52.4446], zoom: 15.6 })
      })
      await settle()
      // at every angle: a sign whose picture comes too late stays away
      const missing = await page.evaluate(() => {
        const { map } = window.__maid
        const drawn = new Set(
          map.queryRenderedFeatures({ layers: ['line-mark-centre'] }).map((f) => f.id),
        )
        const bounds = map.getBounds()
        return map
          .querySourceFeatures('osm-line-centres')
          .filter(
            (f) =>
              f.properties.mk &&
              f.geometry.type === 'Point' &&
              bounds.contains(f.geometry.coordinates as [number, number]) &&
              !drawn.has(f.id),
          )
          .map((f) => f.id)
      })
      report('every conditional road in view has its clock', [], missing)
      await page.screenshot({ path: `${OUT}/map.png` })

      await page.getByRole('button', { name: 'Map style' }).click()
      const legend = page.getByRole('region', { name: 'Legend' })
      const rows = await legend.getByRole('listitem').allInnerTexts()
      report('the legend has a row for 20', true, rows.includes('Up to 20 km/h'))
      report('the legend explains the clock', true, rows.at(-1)?.startsWith('Clock:'))
      await page.screenshot({ path: `${OUT}/legend.png`, animations: 'disabled' })

      await page.evaluate(() => window.__maid.engine.setLens(null))
      await settle()
      const left = await page.evaluate(
        () =>
          window.__maid.map.queryRenderedFeatures({ layers: ['line-mark-centre', 'line-mark'] })
            .length,
      )
      report('no clock without the lens', 0, left)
    },
    'lens=maxspeed&lang=en',
  ),
)
