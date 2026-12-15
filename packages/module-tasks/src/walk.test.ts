import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { syntheticTasks } from '@osm-editor-kit/maid-tasks'
import { nextOpenIndex, visibleIndexes } from './list.ts'
import { createFileCache } from './local.ts'
import { forgetList, type OpenDeps, openTaskText, sortFromHere } from './open.ts'
import { createTasksStore } from './store.ts'
import { type Pos, taskShape, type TaskShape, walkOrder } from './walk.ts'

// about 70 m per 0.001° of longitude at 52° north
const line = (...points: [number, number][]): TaskShape => ({ points, line: true })
const point = (lon: number, lat: number): TaskShape => ({ points: [[lon, lat]], line: false })

describe('many tasks at one place', () => {
  test('come in file order, without a look at all of them on every step', () => {
    const count = 20_000
    const shapes = Array.from({ length: count }, () => point(13, 52))
    const before = performance.now()
    expect(walkOrder(shapes, [13, 52])).toEqual(Array.from({ length: count }, (_, i) => i))
    // about 30 ms; 10 s when every step looks at every task
    expect(performance.now() - before).toBeLessThan(2_000)
  })
})

describe('walkOrder', () => {
  test('starts at the task nearest to the start, or at the first of the file', () => {
    const shapes = [point(13.0, 52), point(13.01, 52), point(13.02, 52)]
    expect(walkOrder(shapes, [13.03, 52])).toEqual([2, 1, 0])
    expect(walkOrder(shapes)).toEqual([0, 1, 2])
  })

  test('takes the line that starts where this one ends, before a nearer one and the file order', () => {
    const shapes = [
      line([13.0, 52.0], [13.001, 52.0]),
      point(13.0, 52.0001), // nearest to the start
      line([13.001, 52.0], [13.002, 52.0]), // follows
    ]
    expect(walkOrder(shapes)).toEqual([0, 2, 1])
  })

  test('of several following lines, the straightest', () => {
    const shapes = [
      line([13.0, 52.0], [13.001, 52.0]),
      line([13.001, 52.0], [13.001, 52.001]), // turns left
      line([13.001, 52.0], [13.002, 52.00001]), // straight on
    ]
    expect(walkOrder(shapes)[1]).toBe(2)
  })

  test('without a following line, the nearest task', () => {
    const shapes = [
      line([13.0, 52.0], [13.001, 52.0]),
      point(13.1, 52.1),
      point(13.0015, 52.0),
      point(13.01, 52.0),
    ]
    expect(walkOrder(shapes)).toEqual([0, 2, 3, 1])
  })

  test('a line drawn the other way that touches the end comes before one touching the start', () => {
    const shapes = [
      line([13.001, 52.0], [13.002, 52.0]),
      line([13.001, 52.0], [13.0, 52.0]), // touches the start
      line([13.003, 52.0], [13.002, 52.0]), // touches the end, drawn against
    ]
    expect(walkOrder(shapes)[1]).toBe(2)
  })

  test('tasks at one place keep the order of the file', () => {
    expect(walkOrder([point(13, 52), point(13, 52), point(13, 52)], [13, 52])).toEqual([0, 1, 2])
  })

  test('is the nearest-neighbour walk that comparing every pair gives', () => {
    const shapes = syntheticTasks(400, 3)
      .features.map(taskShape)
      .map(({ points }) => ({ points: [points[0]!], line: false }))
    const all = shapes.flatMap(({ points }) => points.map((p) => p[1]))
    const perLon = Math.cos((((Math.min(...all) + Math.max(...all)) / 2) * Math.PI) / 180)
    const away = (a: Pos, b: Pos) => ((a[0] - b[0]) * perLon) ** 2 + (a[1] - b[1]) ** 2
    const left = new Set(shapes.keys())
    const expected = [0]
    left.delete(0)
    while (left.size > 0) {
      const here = shapes[expected.at(-1)!]!.points[0]!
      const next = [...left].reduce((a, b) =>
        away(here, shapes[b]!.points[0]!) < away(here, shapes[a]!.points[0]!) ? b : a,
      )
      expected.push(next)
      left.delete(next)
    }
    expect(walkOrder(shapes)).toEqual(expected)
  })

  test('has every one of 20 000 tasks once, the same on every call', () => {
    const shapes = syntheticTasks(20_000, 7).features.map(taskShape)
    const order = walkOrder(shapes, [13.4, 52.5])
    expect(new Set(order).size).toBe(20_000)
    expect(walkOrder(shapes, [13.4, 52.5])).toEqual(order)
  })
})

describe('the order of an open list', () => {
  const text = readFileSync(
    new URL('../../../fixtures/tasks/small.tasks.geojson', import.meta.url),
    'utf8',
  )
  /** One browser: what it keeps, and where its map is */
  function browser() {
    const kept = new Map<string, string>()
    const storage: ModuleStorage = {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    }
    /** A visit: a new page with the map at `centre` */
    const visit = async (centre: Pos) => {
      const map = { centre }
      const deps: OpenDeps = {
        store: createTasksStore(),
        storage,
        cache: createFileCache('off', false),
        mapCentre: () => map.centre,
      }
      await openTaskText(deps, text, 'small.tasks.geojson')
      return { deps, map, state: () => deps.store.getState() }
    }
    return { visit, kept }
  }
  const HERE: Pos = [13.3986378, 52.3866848]
  const THERE: Pos = [13.4093, 52.3821]

  test('"Next open task" walks the rows of the list from top to bottom', async () => {
    const { state } = await browser().visit(HERE)
    const rows = visibleIndexes(state().statuses, 'all', state().order)
    const walked = [state().current!]
    while (walked.length < rows.length) {
      const { statuses, current, order, actions } = state()
      actions.setStatus(current!, 'done')
      const next = nextOpenIndex(state().statuses, current, order)!
      expect(statuses[next]).toBe('open')
      actions.setCurrent(next)
      walked.push(next)
    }
    expect(walked).toEqual(rows)
  })

  test('is the same after a reload, at the same place and with the map elsewhere', async () => {
    const here = browser()
    const first = (await here.visit(HERE)).state().order
    expect((await here.visit(HERE)).state().order).toEqual(first)
    expect((await here.visit(THERE)).state().order).toEqual(first)
    // another browser at the same place gives the same order too
    expect((await browser().visit(HERE)).state().order).toEqual(first)
    expect((await browser().visit(THERE)).state().order).not.toEqual(first)
  })

  test('"Sort again from here" starts at the middle of the map, and that start is kept', async () => {
    const here = browser()
    const { deps, map, state } = await here.visit(HERE)
    const before = state().order
    map.centre = THERE
    expect(state().order).toBe(before)
    sortFromHere(deps)
    const after = state().order
    expect(after).toEqual((await browser().visit(THERE)).state().order)
    expect((await here.visit(HERE)).state().order).toEqual(after)
    // deleting the list from the browser forgets its start too
    await forgetList(deps, state().list!.listKey)
    expect([...here.kept.keys()]).toEqual([])
  })
})
