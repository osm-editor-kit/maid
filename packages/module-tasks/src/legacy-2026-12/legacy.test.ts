import 'fake-indexeddb/auto'
import { describe, expect, it } from 'bun:test'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { EditHistory, ModelContext, OsmNode } from '@osm-editor-kit/maid-model'
import { orderHash } from '@osm-editor-kit/maid-tasks'
import { readStatuses, writeStatusChanges } from '../local.ts'
import { createFileCache } from '../local.ts'
import { openTaskText } from '../open.ts'
import { createTasksStore } from '../store.ts'
import { makeFile } from '../test-support.ts'
import { encodeStatuses } from './codec.ts'
import {
  mirrorKey,
  readLegacyMirror,
  RECOVER_DAYS,
  recoverLegacy,
  takeOverLegacy,
  writeLegacyMirror,
} from './index.ts'

/** The offers made, as the toast would show them */
const toasts: { count: number; mark: () => void }[] = []
const offer = (count: number, mark: () => void) => void toasts.push({ count, mark })

function memoryStorage(): ModuleStorage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

const DAY = 86_400_000
const file = makeFile([{ id: 'a' }, { id: 'b' }, { id: 'c' }])

describe('the old entries (by place)', () => {
  it('reads an entry of an earlier version, which also holds revisions and a generation', async () => {
    const storage = memoryStorage()
    const s = await encodeStatuses(['done', 'open'])
    storage.setItem(mirrorKey('k'), JSON.stringify({ v: 1, s, l: 4, a: 3, h: 'hash1234', g: 'g1' }))
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 2)).toEqual({
      statuses: ['done', 'open'],
    })
  })

  it('ignores an entry for another order, another size, or broken text', async () => {
    const storage = memoryStorage()
    await writeLegacyMirror(storage, 'k', 'hash1234', { statuses: ['done', 'open'] })
    expect(await readLegacyMirror(storage, 'k', 'other', 2)).toBeUndefined()
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 5)).toBeUndefined()
    storage.setItem(mirrorKey('k'), '{not json')
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 2)).toBeUndefined()
    expect(await readLegacyMirror(storage, 'missing', 'h', 2)).toBeUndefined()
  })
})

describe('takeOverLegacy', () => {
  it('takes an old entry over by task id once, keeps it, and lets statuses by id win', async () => {
    const storage = memoryStorage()
    await writeLegacyMirror(storage, 'k', orderHash(file), {
      statuses: ['done', 'skipped', 'done'],
    })
    const before = storage.getItem(mirrorKey('k'))
    writeStatusChanges(storage, 'k', new Map([['c', 'ignored']]))
    expect(await takeOverLegacy(storage, 'k', [file], 1000)).toBe(2)
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['done', 'skipped', 'ignored'])
    expect(storage.getItem(mirrorKey('k'))).toBe(before)
    // once: a task set back to open afterwards stays open on the next start
    writeStatusChanges(storage, 'k', new Map([['a', 'open']]))
    expect(await takeOverLegacy(storage, 'k', [file], 2000)).toBe(0)
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['open', 'skipped', 'ignored'])
  })

  it('opening the list takes over the entry of the file and of the version before', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(`legacy-${Date.now()}`, true)
    const store = createTasksStore()
    await openTaskText({ store, storage, cache }, JSON.stringify(file), 'a.geojson')
    const { listKey, orderHash: hash } = store.getState().list!
    // the old version kept its statuses for the cached file; a regenerated list is opened
    await writeLegacyMirror(storage, listKey, hash, { statuses: ['open', 'done', 'ignored'] })
    const changed = makeFile([{ id: 'c' }, { id: 'b' }, { id: 'new' }])
    await openTaskText({ store, storage, cache }, JSON.stringify(changed), 'a.geojson')
    expect(store.getState().statuses).toEqual(['ignored', 'done', 'open'])
  })
})

describe('recoverLegacy', () => {
  // tasks on n1..n3, each "surface=asphalt, remove note"
  const onMap = makeFile([
    { id: 'a', osm: ['node/1'], options: true },
    { id: 'b', osm: ['node/2'], options: true },
    { id: 'c', osm: ['node/3'], options: true },
  ])

  async function setUp(takenOverAt: number | undefined) {
    toasts.length = 0
    const context = new ModelContext()
    const history = new EditHistory(context)
    const storage = memoryStorage()
    const store = createTasksStore()
    store.getState().actions.open({ file: onMap, fileName: 'f.geojson' })
    const { listKey } = store.getState().list!
    if (takenOverAt !== undefined) {
      // the old version kept "all open" after the upload reset them; b was ignored
      await writeLegacyMirror(storage, listKey, orderHash(onMap), {
        statuses: ['open', 'ignored', 'open'],
      })
      await takeOverLegacy(storage, listKey, [onMap], takenOverAt)
      store
        .getState()
        .actions.open({ file: onMap, fileName: 'f.geojson' }, readStatuses(storage, listKey, onMap))
    }
    const fixed = (n: number) =>
      new OsmNode(context, { id: `n${n}`, loc: [13, 52], tags: { surface: 'asphalt' } })
    return { history, storage, store, listKey, fixed }
  }

  it('offers the tasks whose change is in the data, and marks them only on the click', async () => {
    const { history, storage, store, fixed } = await setUp(1000)
    recoverLegacy(store, storage, history, store.getState().list!, offer, 2000)
    expect(toasts).toHaveLength(0)
    history.merge([fixed(1), fixed(2)])
    // n2's task is ignored: only a is offered, and nothing changed yet
    expect(toasts.map((each) => each.count)).toEqual([1])
    expect(store.getState().statuses).toEqual(['open', 'ignored', 'open'])
    toasts[0]!.mark()
    expect(store.getState().statuses).toEqual(['done', 'ignored', 'open'])
  })

  it('never marks a task twice: set back to open, it stays open', async () => {
    const { history, storage, store, fixed } = await setUp(1000)
    const list = store.getState().list!
    const off = recoverLegacy(store, storage, history, list, offer, 2000)
    history.merge([fixed(1)])
    toasts[0]!.mark()
    store.getState().actions.setStatus(0, 'open')
    off()
    toasts.length = 0
    // the next visit
    recoverLegacy(store, storage, history, list, offer, 3000)
    expect(toasts).toHaveLength(0)
    expect(store.getState().statuses[0]).toBe('open')
  })

  it('does nothing for a list made after the fix, or after the recovery time', async () => {
    const fresh = await setUp(undefined)
    recoverLegacy(
      fresh.store,
      fresh.storage,
      fresh.history,
      fresh.store.getState().list!,
      offer,
      2000,
    )
    fresh.history.merge([fresh.fixed(1)])
    expect(toasts).toHaveLength(0)
    const old = await setUp(0)
    recoverLegacy(
      old.store,
      old.storage,
      old.history,
      old.store.getState().list!,
      offer,
      RECOVER_DAYS * DAY + 1,
    )
    old.history.merge([old.fixed(1)])
    expect(toasts).toHaveLength(0)
  })
})
