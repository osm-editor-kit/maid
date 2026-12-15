import { describe, expect, it } from 'bun:test'
import type { OsmJsonElement } from '@osm-editor-kit/maid-model'
import { ElementLoadError } from '@osm-editor-kit/maid-renderer'
import {
  Absences,
  absenceOfError,
  deletionOf,
  type ElementSource,
  lookUp,
  whenTilesSettled,
} from './absence.ts'

describe('absenceOfError', () => {
  it('tells deleted (410), not found (404) and failed (anything else) apart', () => {
    expect(absenceOfError(new ElementLoadError('OSM API answered 410', 410))).toEqual({
      kind: 'deleted',
    })
    expect(absenceOfError(new ElementLoadError('OSM API answered 404', 404))).toEqual({
      kind: 'not-found',
    })
    expect(absenceOfError(new ElementLoadError('OSM API answered 500', 500))).toEqual({
      kind: 'failed',
      reason: 'OSM API answered 500',
    })
    expect(absenceOfError(new ElementLoadError('no answer from the OSM API (offline)'))).toEqual({
      kind: 'failed',
      reason: 'no answer from the OSM API (offline)',
    })
  })
})

describe('deletionOf', () => {
  const v1 = { type: 'way', id: 5, version: 1, visible: true, user: 'a' } as OsmJsonElement
  const v2 = {
    type: 'way',
    id: 5,
    version: 2,
    visible: false,
    user: 'b',
    timestamp: '2026-12-10T09:14:00Z',
    changeset: 7,
  } as OsmJsonElement
  it('takes who and when from the last version when it is deleted', () => {
    expect(deletionOf([v1, v2])).toEqual({
      kind: 'deleted',
      user: 'b',
      timestamp: '2026-12-10T09:14:00Z',
      changeset: 7,
      version: 2,
    })
  })
  it('says only "deleted" when the history does not show the deletion', () => {
    expect(deletionOf([v1])).toEqual({ kind: 'deleted' })
    expect(deletionOf([])).toEqual({ kind: 'deleted' })
  })
})

/** A source whose loads fail with the given status (undefined: they succeed), counting the requests */
function sourceOf(status: number | undefined, history: OsmJsonElement[] | 'fails' = []) {
  const asked: string[] = []
  const source: ElementSource = {
    entity: () => undefined,
    loadEntity: async (id) => {
      asked.push(`load ${id}`)
      if (status !== undefined) throw new ElementLoadError(`OSM API answered ${status}`, status)
    },
    elementHistory: async (id) => {
      asked.push(`history ${id}`)
      if (history === 'fails') throw new ElementLoadError('OSM API answered 500', 500)
      return history
    },
  }
  return { asked, source }
}

describe('lookUp', () => {
  const deleted = { type: 'way', id: 5, version: 3, visible: false, user: 'b' } as OsmJsonElement

  it('notes a deleted element with its history, once', async () => {
    const absences = new Absences()
    const { asked, source } = sourceOf(410, [deleted])
    await lookUp(absences, source, 'w5')
    await lookUp(absences, source, 'w5')
    expect(absences.get('w5')).toMatchObject({ kind: 'deleted', user: 'b', version: 3 })
    expect(asked).toEqual(['load w5', 'history w5'])
  })

  it('keeps "deleted" when the history fails', async () => {
    const absences = new Absences()
    await lookUp(absences, sourceOf(410, 'fails').source, 'w5')
    expect(absences.get('w5')).toEqual({ kind: 'deleted' })
  })

  it('notes "not found" without asking for a history', async () => {
    const absences = new Absences()
    const { asked, source } = sourceOf(404)
    await lookUp(absences, source, 'n9')
    expect(absences.get('n9')).toEqual({ kind: 'not-found' })
    expect(asked).toEqual(['load n9'])
  })

  it('asks a failed element again, and forgets it once it loaded', async () => {
    const absences = new Absences()
    await lookUp(absences, sourceOf(503).source, 'w5')
    expect(absences.get('w5')?.kind).toBe('failed')
    await lookUp(absences, sourceOf(undefined).source, 'w5')
    expect(absences.get('w5')).toBeUndefined()
  })

  it('asks nothing for a new feature or one in the data', async () => {
    const absences = new Absences()
    const { asked, source } = sourceOf(410)
    await lookUp(absences, source, 'w-1')
    await lookUp(absences, { ...source, entity: () => ({}) }, 'w5')
    expect(asked).toEqual([])
  })

  it('tells its listeners while it looks', async () => {
    const absences = new Absences()
    const seen: (string | undefined)[] = []
    absences.subscribe(() => seen.push(absences.get('w5')?.kind))
    await lookUp(absences, sourceOf(404).source, 'w5')
    expect(seen).toEqual(['checking', 'not-found'])
  })
})

describe('whenTilesSettled', () => {
  const engine = (inflight: number, zoom = 17) => ({
    tiles: { firstLoadDone: true, inflight, osmZoom: () => zoom },
    options: { minDataZoom: 16 },
  })
  it('waits for the tiles in flight, not below the data zoom', async () => {
    let calls = 0
    const busy = engine(1)
    whenTilesSettled(busy, () => calls++)
    await Bun.sleep(350)
    expect(calls).toBe(0)
    busy.tiles.inflight = 0
    await Bun.sleep(350)
    expect(calls).toBe(1)
    whenTilesSettled(engine(1, 12), () => calls++)
    await Bun.sleep(350)
    expect(calls).toBe(2)
  })
  it('does not call after a cancel', async () => {
    let calls = 0
    const cancel = whenTilesSettled(engine(0), () => calls++)
    cancel()
    await Bun.sleep(350)
    expect(calls).toBe(0)
  })
})
