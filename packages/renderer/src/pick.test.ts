import { describe, expect, test } from 'bun:test'
import type { MaidEngine } from './engine'
import { SOURCES } from './layers'
import { pickWithLockedFeature } from './pick'

type Hit = { id: string; source: string }

/** An engine with a map that answers every query with `hits`, counting the queries */
function host(hits: Hit[], locked: string[], nodeWays: Record<string, string[]> = {}) {
  const queries = { count: 0 }
  const lockedSet = new Set(locked)
  const engine = {
    map: {
      queryRenderedFeatures: () => {
        queries.count++
        return hits
      },
    },
    data: { nodeWays: new Map(Object.entries(nodeWays)) },
    isUnpickable: (id: string) => lockedSet.has(id),
    isLockedFeature: (id: string) => lockedSet.has(id),
  } as unknown as MaidEngine
  return { engine, queries }
}

const at = { x: 10, y: 10 }

describe('pickWithLockedFeature', () => {
  test('a locked road over an editable area is the road, from one query', () => {
    const { engine, queries } = host(
      [
        { id: 'w2', source: SOURCES.areas },
        { id: 'w1', source: SOURCES.lines },
      ],
      ['w1'],
    )
    expect(pickWithLockedFeature(engine, at, [], 6)).toEqual({ id: null, locked: 'w1' })
    expect(queries.count).toBe(1)
  })

  test('an editable feature first in the priority, or level with the locked one, wins', () => {
    const point = host(
      [
        { id: 'w1', source: SOURCES.lines },
        { id: 'n5', source: SOURCES.points },
      ],
      ['w1'],
    )
    expect(pickWithLockedFeature(point.engine, at, [], 6)).toEqual({ id: 'n5', locked: null })
    const level = host(
      [
        { id: 'w1', source: SOURCES.lines },
        { id: 'w2', source: SOURCES.lines },
      ],
      ['w1'],
    )
    expect(pickWithLockedFeature(level.engine, at, [], 6)).toEqual({ id: 'w2', locked: null })
  })

  test('a locked vertex stands for its locked road', () => {
    const { engine } = host([{ id: 'n1', source: SOURCES.vertices }], ['n1', 'w7'], {
      n1: ['w3', 'w7'],
    })
    expect(pickWithLockedFeature(engine, at, [], 6)).toEqual({ id: null, locked: 'w7' })
  })

  test('nothing locked: the editable pick, or nothing', () => {
    expect(
      pickWithLockedFeature(host([{ id: 'w2', source: SOURCES.areas }], []).engine, at, [], 6),
    ).toEqual({ id: 'w2', locked: null })
    expect(pickWithLockedFeature(host([], []).engine, at, [], 6)).toEqual({
      id: null,
      locked: null,
    })
  })
})
