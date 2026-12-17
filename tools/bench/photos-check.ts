/**
 * Photos check for Maid: what a click and the pointer pick where street-level photos lie on a road. The photos are made
 * up (`window.__madeUpPhotos`, module-street-imagery/src/made-up-photos.ts) and placed on and beside a road of the
 * fixture; no photo service is asked, and every request outside localhost is blocked and fails the check.
 * Then the viewer's "Use" menu on its own: the viewer is off in an automated browser.
 * Real mouse moves and clicks; the selection and the open photo (the URL's `photo`) are read back after each.
 *
 *   bun tools/bench/photos-check.ts [scene] --app maid
 *
 * `PHOTO_SHOTS=<dir>` saves the map at a middle and a close zoom, with a photo open, and the menu.
 * Prints one line per check: `ok <check>`, or `FAIL <check>` with expected and actual. Exits 1 on any failure.
 */
import { checkHelpers, type XY } from './check-helpers'
import { runCheck } from './check-page'

const sceneName = process.argv[2] ?? 'small'
const shots = process.env.PHOTO_SHOTS

/** OSM zooms (MapLibre's plus one): where the rings have just their full size, and close on a road */
const MIDDLE = 18.5
const CLOSE = 21
/** Metres beside the road where a photo may lie on open ground */
const SIDES = [9, -9, 12, -12, 15, -15, 18, -18]

/** The sign's value in Mapillary's naming, of a group that is shown by default */
const SIGN_VALUE = 'regulatory--maximum-speed-limit-30--g1'
/** Drawn here: the icons of a person's signs come from a server */
const SIGN_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="17" fill="#fff" stroke="#c8102e" stroke-width="5"/><text x="20" y="27" font-family="sans-serif" font-size="19" font-weight="700" text-anchor="middle">30</text></svg>')}`

/** The dev server's address of the viewer's menu */
const USE_MENU = `/@fs${new URL('../../packages/module-street-imagery/src/use-photo-menu.tsx', import.meta.url).pathname}`

type LngLat = [number, number]

process.exit(
  await runCheck(sceneName, async ({ page, report, settle }) => {
    // --- pick: a straight piece of a road with nothing else near it, and open ground beside it ---
    const road = (await page.evaluate(() => {
      const { map, engine } = window.__maid
      const centre = map.getCenter()
      const box = map.getCanvas().getBoundingClientRect()
      const found: { id: string; at: LngLat; along: LngLat; length: number }[] = []
      type LngLat = [number, number]
      const metres = (a: LngLat, b: LngLat) =>
        Math.hypot(
          (a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180),
          (a[1] - b[1]) * 111320,
        )
      for (const id of new Set(map.queryRenderedFeatures().map((f) => String(f.id ?? '')))) {
        const way = id.startsWith('w') ? engine.data.way(id) : undefined
        if (
          !way ||
          way.isClosed() ||
          !/^(residential|tertiary|secondary)$/.test(way.tags.highway ?? '')
        )
          continue
        for (let i = 1; i < way.nodes.length; i++) {
          const a = engine.data.node(way.nodes[i - 1]!)?.loc as LngLat | undefined
          const b = engine.data.node(way.nodes[i]!)?.loc as LngLat | undefined
          if (!a || !b) continue
          const length = metres(a, b)
          const at: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          const p = map.project(at)
          if (p.x < 0 || p.y < 0 || p.x > box.width || p.y > box.height) continue
          if (length > 25)
            found.push({ id, at, along: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], length })
        }
      }
      found.sort(
        (a, b) => metres(a.at, [centre.lng, centre.lat]) - metres(b.at, [centre.lng, centre.lat]),
      )
      return { road: found[0] ?? null }
    })) as { road: { id: string; at: LngLat; along: LngLat } | null }
    if (!road.road) {
      report('find a straight road in view', 'found', road)
      return
    }
    const { id: roadId, at, along } = road.road
    /** A place `m` metres along the road from its middle, and `side` metres to its side */
    const cos = Math.cos((at[1] * Math.PI) / 180)
    const place = (m: number, side = 0): LngLat => [
      at[0] + along[0] * m - (along[1] / cos) * side,
      at[1] + along[1] * m + along[0] * cos * side,
    ]
    const heading = ((Math.atan2(along[0] * cos, along[1]) * 180) / Math.PI + 360) % 360
    const photo = (photoId: string, lngLat: LngLat, isPano: boolean, sequenceId = 'ring') => ({
      providerId: 'panoramax' as const,
      photoId,
      sequenceId,
      capturedAt: Date.UTC(2026, 5, 1),
      isPano,
      heading,
      lngLat,
    })
    await page.addInitScript(
      (photos) => {
        window.__madeUpPhotos = photos
      },
      [
        ...[-8, -4, 0, 4].map((m, i) => photo(`pano-${i}`, place(m), true)),
        photo('flat', place(9), false, 'flat'),
        // beside the road: one of them lies on open ground, for a ring that covers nothing
        ...SIDES.map((side) => photo(`aside${side}`, place(0, side), true, 'aside')),
      ],
    )
    // a traffic sign on the road, where no photo is
    await page.addInitScript(
      ({ icon, bare, ...sign }) => {
        window.__madeUpSigns = [sign, { ...sign, ...bare }]
        window.__madeUpSignIcons = { [sign.value]: icon }
      },
      {
        providerId: 'mapillary-signs' as const,
        featureId: 'sign-1',
        value: SIGN_VALUE,
        firstSeenAt: Date.UTC(2025, 5, 1),
        lastSeenAt: Date.UTC(2026, 5, 1),
        lngLat: place(2),
        icon: SIGN_ICON,
        // a value without an icon
        bare: {
          featureId: 'sign-bare',
          value: 'regulatory--maximum-speed-limit-35--g1',
          lngLat: place(-12),
        },
      },
    )
    const open = async (zoom: number) => {
      const url = new URL(page.url())
      url.searchParams.set('photo_overlay', 'panoramax,mapillary-signs')
      for (const name of ['photo', 'map']) url.searchParams.delete(name)
      url.searchParams.delete('id')
      url.hash = `map=${zoom}/${at[1]}/${at[0]}`
      // a load of its own: the init script puts the photos in, and a changed hash alone would not load the page
      await page.goto('about:blank')
      await page.goto(url.href)
      await page.waitForFunction(() => window.__bench !== undefined, undefined, { timeout: 30000 })
      await page.evaluate(() => window.__bench.ready())
      await settle()
      await page.waitForFunction(
        () =>
          window.__maid.map.getLayer('photos-panoramax') !== undefined &&
          window.__maid.map.queryRenderedFeatures({ layers: ['photos-panoramax'] }).length >= 6,
        undefined,
        { timeout: 10000 },
      )
      await settle()
    }
    const shot = async (name: string) => {
      if (!shots) return
      await page.screenshot({
        path: `${shots}/${name}.png`,
        clip: { x: 500, y: 250, width: 600, height: 500 },
      })
      console.log(`screenshot: ${shots}/${name}.png`)
    }

    await open(MIDDLE)
    await shot('middle')
    await open(CLOSE)
    await shot('close')
    const { click, abs, selection } = await checkHelpers(page, settle)
    const screen = (lngLat: LngLat) =>
      page.evaluate((p) => {
        const { x, y } = window.__maid.map.project(p)
        return { x, y }
      }, lngLat) as Promise<XY>
    /** The place on the screen `px` pixels from a photo, along the road or to its side */
    const near = async (photoAt: LngLat, px: number, direction: 'along' | 'side' = 'along') => {
      const p = await screen(photoAt)
      const q = await screen(direction === 'along' ? place(1) : place(0, 1))
      const o = await screen(place(0))
      const length = Math.hypot(q.x - o.x, q.y - o.y)
      return { x: p.x + ((q.x - o.x) / length) * px, y: p.y + ((q.y - o.y) / length) * px }
    }
    const openPhoto = () => new URL(page.url()).searchParams.get('photo')
    const hoverAt = async (p: XY) => {
      const to = abs(p)
      await page.mouse.move(to.x + 60, to.y + 60)
      await page.mouse.move(to.x, to.y)
      await settle()
      return page.evaluate(() => ({
        hover: window.__maid.engine.hoverTarget(),
        cursor: window.__maid.map.getCanvas().style.cursor,
        // the photo that the map marks
        photo: (window.__maid.map.queryRenderedFeatures({
          layers: ['photo-hover', 'photo-hover-sign'],
        })[0]?.properties.id ?? null) as string | null,
      }))
    }

    // --- the dot on the road is the photo's ---
    const dot = await near(place(0), 0)
    report(
      'hover on the dot: the road is not marked',
      { hover: null, cursor: 'pointer', photo: 'pano-2' },
      await hoverAt(dot),
    )
    await click(dot)
    report('click on the dot opens the photo', 'panoramax/pano-2', openPhoto())
    report('click on the dot selects no road', [], await selection())
    await shot('close-open')

    // --- the ring of another photo over the road is the road's, and the open photo stays ---
    const ring = await near(place(4), 8)
    report(
      'hover on the ring over the road marks the road',
      { hover: roadId, cursor: 'pointer', photo: null },
      await hoverAt(ring),
    )
    await click(ring)
    report('click on the ring over the road selects the road', [roadId], await selection())
    report('click on the ring over the road keeps the open photo', 'panoramax/pano-2', openPhoto())

    // --- the cone of a flat photo over the road: the same ---
    const cone = await near(place(9), 13)
    report(
      'hover on the cone over the road marks the road',
      { hover: roadId, cursor: 'pointer', photo: null },
      await hoverAt(cone),
    )
    await click(cone)
    report('click on the cone over the road selects the road', [roadId], await selection())
    report('click on the cone over the road keeps the open photo', 'panoramax/pano-2', openPhoto())
    await click(await near(place(9), 0))
    report('click on the dot of the flat photo opens it', 'panoramax/flat', openPhoto())

    report(
      'a sign without an icon has a pin too',
      ['sign-1', 'sign-bare'],
      await page.evaluate(() =>
        window.__maid.map
          .queryRenderedFeatures({ layers: ['maid-mapillary-sign-icons'] })
          .map((feature) => String(feature.properties.featureId ?? feature.id))
          .sort((a, b) => a.localeCompare(b)),
      ),
    )
    // --- a traffic sign on the road: the pin is the sign's, the road beside its tip is the road's ---
    const signAt = await near(place(2), 0)
    const above = (dx: number, dy: number) => ({ x: signAt.x + dx, y: signAt.y - dy })
    for (const [where, p] of [
      ['the tip', above(0, 2)],
      ['the plate', above(0, 19)],
      ['the edge of the plate', above(12, 19)],
    ] as const)
      report(
        `hover on ${where} of a sign's pin marks the sign, not the road`,
        { hover: null, cursor: 'pointer', photo: 'sign-1' },
        await hoverAt(p),
      )
    await shot('hover-sign')
    report(
      'hover beside the tip of the pin marks the road',
      { hover: roadId, cursor: 'pointer', photo: null },
      await hoverAt(above(8, 1)),
    )
    const before = openPhoto()
    const selectedRoad = await selection()
    await click(above(0, 19))
    report(
      'click on the pin selects the sign and no road',
      { sign: 'sign-1', selection: selectedRoad, photo: before },
      {
        sign: await page.evaluate(
          () =>
            window.__maid.map.queryRenderedFeatures({ layers: ['selected-sign'] })[0]?.properties
              .signId ?? null,
        ),
        selection: await selection(),
        photo: openPhoto(),
      },
    )
    await shot('selected-sign')

    // --- the ring where it covers nothing: the photo's ---
    const free = (await page.evaluate(
      (places) =>
        places.findIndex((p) => {
          const { map } = window.__maid
          const { x, y } = map.project(p)
          const around = map.queryRenderedFeatures([
            [x - 30, y - 30],
            [x + 30, y + 30],
          ])
          return around.every((f) => f.source.includes('panoramax'))
        }),
      SIDES.map((side) => place(0, side)),
    )) as number
    const side = SIDES[free]
    if (side === undefined) {
      report('find open ground beside the road', 'found', null)
      return
    }
    const aside = await near(place(0, side), 8, 'side')
    report(
      'hover on a ring over open ground: the pointer',
      { hover: null, cursor: 'pointer', photo: `aside${side}` },
      await hoverAt(aside),
    )
    await shot('hover-ring')
    report(
      'hover on the dot of the same photo: the same mark',
      { hover: null, cursor: 'pointer', photo: `aside${side}` },
      await hoverAt(await near(place(0, side), 0, 'side')),
    )
    await shot('hover-dot')
    await page.mouse.move(800, 5)
    await settle()
    report(
      'the pointer leaves the map: no photo is marked',
      0,
      await page.evaluate(
        () =>
          window.__maid.map.queryRenderedFeatures({ layers: ['photo-hover', 'photo-hover-sign'] })
            .length,
      ),
    )
    await click(aside)
    report(
      'click on a ring over open ground opens its photo',
      `panoramax/aside${side}`,
      openPhoto(),
    )

    // --- beyond the ring nothing is the photo's: before, the disk reached this far ---
    await click(await near(place(0), 0))
    const outside = await near(place(0, side), 14, 'side')
    report(
      'hover beside the ring: open ground',
      { hover: null, cursor: 'grab', photo: null },
      await hoverAt(outside),
    )
    await click(outside)
    report('click beside the ring keeps the open photo', 'panoramax/pano-2', openPhoto())

    // --- the viewer's "Use" menu: its own component beside the map, since the viewer is off in an automated browser ---
    await page.evaluate(
      async ({ id, menu }) => {
        const { engine } = window.__maid
        void window.__bench.select(id)
        engine.changeTags([id], { set: { mapillary: '7;8' } }, 'two photos')
        // through the dev server, so that the menu shares the app's React, stores and texts
        const load = (path: string) => import(/* @vite-ignore */ path)
        const [react, dom, { UsePhotoMenu }] = await Promise.all([
          load('/@id/react'),
          load('/@id/react-dom/client'),
          load(menu),
        ])
        const host = document.createElement('div')
        host.id = 'use-menu'
        host.style.cssText = 'position:fixed;top:120px;left:420px;z-index:30;background:#fff'
        document.body.append(host)
        const photo = { providerId: 'mapillary', photoId: '42' }
        const { createElement } = react.default ?? react
        ;(dom.default ?? dom)
          .createRoot(host)
          .render(createElement(UsePhotoMenu, { photo, engine }))
      },
      { id: roadId, menu: USE_MENU },
    )
    const value = (key = 'mapillary') =>
      page.evaluate(
        ([id, k]) => window.__maid.engine.data.way(id!)?.tags[k!] ?? null,
        [roadId, key],
      )
    const undo = () => page.evaluate(() => window.__maid.engine.undo())
    const panel = page.getByRole('dialog', { name: /Use this photo/ })
    const row = panel.locator('button', { has: page.locator('code', { hasText: /^mapillary$/ }) })
    const replaces = async () => (await row.innerText()).includes('replaces 2 photos')
    const menuShot = async (name: string) => {
      if (!shots) return
      await page.waitForTimeout(300)
      await page.screenshot({
        path: `${shots}/${name}.png`,
        clip: { x: 400, y: 100, width: 800, height: 720 },
      })
    }
    await page.locator('#use-menu button').click()
    await row.hover()
    report('Use menu: the label without Shift names no replacement', false, await replaces())
    await menuShot('use-menu')
    await page.keyboard.down('Shift')
    report('Use menu: holding Shift says what is replaced', true, await replaces())
    await menuShot('use-menu-shift')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    report('Use menu: the window loses the focus: the label is back', false, await replaces())
    await row.click()
    report('Use menu: Shift and a click replace the value', '42', await value())
    // force: the row says that it is no choice now (aria-disabled), and Playwright would wait for it
    await row.click({ force: true })
    report('Use menu: Shift and a click on the only photo keep it', '42', await value())
    await page.keyboard.up('Shift')
    await undo()
    report('Use menu: one undo brings both photos back', '7;8', await value())
    await row.focus()
    await page.keyboard.press('Shift+Enter')
    report('Use menu: Shift+Enter replaces as well', '42', await value())
    await undo()
    report('Use menu: let go, the label is back', false, await replaces())
    await row.click()
    report('Use menu: a plain click appends', '7;8;42', await value())
    await undo()
    await panel
      .locator('button', { has: page.locator('code', { hasText: /^mapillary:forward$/ }) })
      .click({ modifiers: ['Shift'] })
    report(
      'Use menu: Shift on a key without a value adds the photo and leaves the others',
      { forward: '42', plain: '7;8' },
      { forward: await value('mapillary:forward'), plain: await value() },
    )
    report(
      'Use menu: no text of the page got selected',
      '',
      await page.evaluate(() => String(getSelection())),
    )
  }),
)
