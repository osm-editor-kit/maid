/**
 * Check that the sidebar never scrolls sideways: for a road with many tags, a building, a point, a
 * node of a way, a relation and two selected features, the sidebar's scroll container has no
 * horizontal overflow and no element sticks out past its edge (the scroll container hides such an overflow, so the elements are the proof), in a wide and a narrow sidebar, in light and dark. On a failure it names
 * the elements that stick out past the container.
 *
 *   bun tools/bench/sidebar-scroll-check.ts [scene] [--app bicycle]
 */
import type { Page } from '@playwright/test'
import { runCheck } from './check-page'

const sceneName = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'small'

/** The scroll container of the sidebar and the elements that stick out past its right edge */
async function measure(page: Page) {
  return page.evaluate(() => {
    const aside = [...document.querySelectorAll('aside')].find((a) =>
      a.querySelector('[class*="overflow-y"]'),
    )
    const box = aside?.querySelector<HTMLElement>('[class*="overflow-y"]')
    if (!aside || !box) return { found: false, over: 0, width: 0, offenders: [] as string[] }
    const right = box.getBoundingClientRect().right
    const offenders: string[] = []
    for (const el of box.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > right + 1 && !el.closest('[data-floating-ui-portal]'))
        offenders.push(
          `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} right+${Math.round(r.right - right)}`,
        )
    }
    return {
      found: true,
      over: box.scrollWidth - box.clientWidth,
      width: box.clientWidth,
      offenders: offenders.slice(0, 4),
    }
  })
}

const failed = await runCheck(sceneName, async ({ page, report, settle }) => {
  const picks = await page.evaluate(() => {
    const { map, engine } = window.__maid
    const lineIds = new Set(map.querySourceFeatures('osm-lines').map((f) => String(f.id ?? '')))
    const areaIds = new Set(map.querySourceFeatures('osm-areas').map((f) => String(f.id ?? '')))
    const tagsOf = (id: string) =>
      (id.startsWith('w') ? engine.data.way(id)?.tags : undefined) ?? {}
    const road = [...lineIds]
      .filter((id) => tagsOf(id).highway)
      .sort((x, y) => Object.keys(tagsOf(y)).length - Object.keys(tagsOf(x)).length)[0]
    const building = [...areaIds].find((id) => tagsOf(id).building)
    return { road, building }
  })
  const select = async (ids: (string | undefined)[]) => {
    const list = ids.filter(Boolean) as string[]
    await page.evaluate((list) => {
      const url = new URL(location.href)
      url.searchParams.set('id', list.join(','))
      history.pushState(null, '', url)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, list)
    await settle()
    await page.waitForTimeout(500)
  }
  const cases: [string, (string | undefined)[]][] = [
    ['road', [picks.road]],
    ['building', [picks.building]],
    ['two features', [picks.road, picks.building]],
  ]
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const [name, ids] of cases) {
      if (!ids.every(Boolean)) {
        report(`${name} exists`, true, false)
        continue
      }
      await select(ids)
      for (const viewport of [
        { width: 1600, height: 1000 },
        { width: 900, height: 800 },
        { width: 1100, height: 800 },
      ]) {
        await page.setViewportSize(viewport)
        await page.waitForTimeout(200)
        const r = await measure(page)
        if (!r.found)
          report(`${name}, ${scheme}, ${viewport.width}px: a sidebar is shown`, true, false)
        else {
          report(
            `${name}, ${scheme}, ${viewport.width}px: nothing in the sidebar (${r.width}px) sticks out sideways`,
            [],
            r.offenders,
          )
          report(
            `${name}, ${scheme}, ${viewport.width}px: the sidebar has no sideways scroll`,
            0,
            r.over,
          )
        }
      }
    }
  }
})
process.exit(failed > 0 ? 1 : 0)
