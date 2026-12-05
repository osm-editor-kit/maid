/**
 * What the browser checks share: a Maid page on a scene with every request outside localhost
 * blocked, a reporter that prints `ok` or `FAIL` lines, and a reader for what the map has in its
 * sources.
 */
import { chromium, type Page } from '@playwright/test'
import { defaultFilters } from '../../packages/filters/src/index'
import { EDIT_SOURCES, SOURCES } from '../../packages/renderer/src/layers'
import { getScene } from '../fixtures/scenes'
import { PORTS } from '../ports'
import { APPS, takeApp } from './args'
import { noBackground } from './no-background'

/**
 * The app the check runs against (`--app maid|bicycle|parking`, default maid). Taken here, when this module
 * loads, so it runs before any check reads `process.argv` (see args.ts).
 */
export const app = takeApp()

/** The app's dev server port; `MAID_APP_PORT=<port>` for a server on another port (one another session's `bun run dev` does not hold) */
export const appPort = Number(process.env.MAID_APP_PORT ?? APPS[app].port)

/**
 * Apps whose config starts with other filter states than the default ones (Maid Lanes shows points
 * and buildings read-only, Maid Golf roads and buildings). A check that edits those objects would fail there, so it gets the
 * default states in the URL unless it sets `filters=` itself or asks for the app's own states.
 */
const FOCUSED_APPS: readonly string[] = ['lanes', 'golf', 'climbing', 'buildings', 'zones']
const DEFAULT_FILTER_PARAM = `filters=${defaultFilters.map((f) => `${f.id}:${f.state}`).join(',')}`

export type Check = {
  page: Page
  /** Prints one line and counts a failure when expected and actual differ (compared as JSON) */
  report: (label: string, expected: unknown, actual: unknown) => void
  /** Resolves when the map has drawn everything that was asked for */
  settle: () => Promise<void>
  /** Per id: the kinds of source (areas, lines, points, vertices) that hold a visible feature for it */
  drawnIn: (ids: string[]) => Promise<Record<string, string[]>>
}

/** Opens the scene, runs `body` and returns the exit code: 1 if anything failed */
export async function runCheck(
  sceneName: string,
  body: (check: Check) => Promise<void>,
  /** More URL parameters, e.g. `filters=buildings:hidden` */
  query = '',
  /** A browser with a touch screen, for checks that send touch events */
  hasTouch = false,
  /** Browser permissions the page gets, e.g. `clipboard-read` for a paste check. None by default. */
  permissions: string[] = [],
  /** Keep the app's own filter states, for a check of those (see FOCUSED_APPS) */
  appFilters = false,
): Promise<number> {
  const scene = getScene(sceneName)
  const filterParam =
    FOCUSED_APPS.includes(app) && !appFilters && !query.includes('filters=')
      ? `&${DEFAULT_FILTER_PARAM}`
      : ''
  console.log(`app ${app} on port ${appPort}`)
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  let failed = 0
  const report: Check['report'] = (label, expected, actual) => {
    if (JSON.stringify(expected) === JSON.stringify(actual)) console.log(`ok ${label}`)
    else {
      failed++
      console.log(
        `FAIL ${label}: expected ${JSON.stringify(expected)}, actual ${JSON.stringify(actual)}`,
      )
    }
  }
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, hasTouch })
    if (permissions.length > 0) await context.grantPermissions(permissions)
    const page = await context.newPage()
    const blocked = new Map<string, number>()
    await context.route(
      (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
      (route) => {
        const host = new URL(route.request().url()).hostname
        blocked.set(host, (blocked.get(host) ?? 0) + 1)
        return route.abort()
      },
    )
    // MAID_MOCK_PORT: the mock API of another port, for a check of a scene the running mock was started without
    const mockPort = process.env.MAID_MOCK_PORT
    if (mockPort) {
      await context.route(`http://localhost:${PORTS.mockApi}/**`, (route) =>
        route.continue({
          url: route.request().url().replace(`:${PORTS.mockApi}/`, `:${mockPort}/`),
        }),
      )
    }
    page.on('pageerror', (error) =>
      report(
        'no uncaught page error',
        'none',
        error.stack?.split('\n').slice(0, 4).join(' | ') ?? error.message,
      ),
    )
    // a query that starts with # goes into the hash, as iD's links have it; the background stays off (noBackground)
    await page.goto(
      noBackground(
        `http://localhost:${appPort}/?scene=${sceneName}${filterParam}${query && !query.startsWith('#') ? `&${query}` : ''}#map=${scene.zoom}/${scene.center[1]}/${scene.center[0]}${query.startsWith('#') ? `&${query.slice(1)}` : ''}`,
      ),
    )
    await page.waitForFunction(() => window.__bench !== undefined, undefined, {
      timeout: 30000,
    })
    await page.evaluate(() => window.__bench.ready())
    const settle = () => page.evaluate(() => window.__bench.settled()) as Promise<void>
    await settle()
    const pairs = (Object.keys(EDIT_SOURCES) as (keyof typeof EDIT_SOURCES)[]).map(
      (name): [string, string, string] => [name, SOURCES[name], EDIT_SOURCES[name]],
    )
    const drawnIn: Check['drawnIn'] = (ids) =>
      page.evaluate(
        ({ ids, pairs }) => {
          const { map } = window.__maid
          const out: Record<string, string[]> = {}
          for (const id of ids) {
            out[id] = []
            for (const [name, base, live] of pairs) {
              const has = (source: string) =>
                map.querySourceFeatures(source).some((f: any) => String(f.id) === id)
              // a base copy that an edit replaced stays in its source, hidden by feature state
              const hidden = map.getFeatureState({ source: base, id })?.editing === true
              if (has(live) || (has(base) && !hidden)) out[id]!.push(name)
            }
          }
          return out
        },
        { ids, pairs },
      )
    await body({ page, report, settle, drawnIn })
    report('no request outside localhost', {}, Object.fromEntries(blocked))
    return failed ? 1 : 0
  } finally {
    await browser.close()
  }
}
