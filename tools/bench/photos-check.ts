/**
 * Photos check for Maid: what a click and the pointer pick where street-level photos lie on a road. The photos are made
 * up (`window.__madeUpPhotos`, module-street-imagery/src/made-up-photos.ts) and placed on and beside a road of the
 * fixture; no photo service is asked, and every request outside localhost is blocked and fails the check.
 * Real mouse moves and clicks; the selection and the open photo (the URL's `photo`) are read back after each.
 *
 *   bun tools/bench/photos-check.ts [scene] --app maid
 *
 * `PHOTO_SHOTS=<dir>` saves the map at a middle and a close zoom, and with a photo open.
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
      (sign) => {
        window.__madeUpSigns = [sign]
      },
      {
        providerId: 'mapillary-signs' as const,
        featureId: 'sign-1',
        value: SIGN_VALUE,
        firstSeenAt: Date.UTC(2025, 5, 1),
        lastSeenAt: Date.UTC(2026, 5, 1),
        lngLat: place(2),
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
        photo: (window.__maid.map.queryRenderedFeatures({ layers: ['photo-hover'] })[0]?.properties
          .id ?? null) as string | null,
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

    // --- a traffic sign on the road: its icon is the sign's, with a mark of its own ---
    await page.evaluate((value) => {
      // a red square in place of the icon, which the module loads from a server only for a person
      const size = 56
      const data = new Uint8Array(size * size * 4)
      for (let i = 0; i < data.length; i += 4) data.set([200, 30, 30, 255], i)
      const { map } = window.__maid
      if (map.hasImage(value)) map.removeImage(value)
      map.addImage(value, { width: size, height: size, data }, { pixelRatio: 2 })
    }, SIGN_VALUE)
    await settle()
    for (const [where, px] of [
      ['the middle', 0],
      ['the edge', 11],
    ] as const)
      report(
        `hover on ${where} of a traffic sign marks the sign, not the road`,
        { hover: null, cursor: 'pointer', photo: 'sign-1' },
        await hoverAt(await near(place(2), px)),
      )
    await shot('hover-sign')
    report(
      'hover beside the sign marks the road',
      { hover: roadId, cursor: 'pointer', photo: null },
      await hoverAt(await near(place(2), 22)),
    )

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
        () => window.__maid.map.queryRenderedFeatures({ layers: ['photo-hover'] }).length,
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
  }),
)
