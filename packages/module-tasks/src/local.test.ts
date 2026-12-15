import 'fake-indexeddb/auto'
import { describe, expect, it } from 'bun:test'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { orderHash } from '@osm-editor-kit/maid-tasks'
import {
  brokenProgressKey,
  changedStatuses,
  createFileCache,
  keepStatuses,
  LAST_LIST_KEY,
  mergeLegacy,
  mirrorKey,
  progressKey,
  RECOVER_DAYS,
  readLegacyMirror,
  readProgress,
  readStatuses,
  writeLegacyMirror,
  writeStatusChanges,
} from './local.ts'
import { forgetList, openTaskText, restoreLastList } from './open.ts'
import { encodeStatuses } from './progress-codec.ts'
import { createTasksStore } from './store.ts'
import { makeFile } from './test-support.ts'

function memoryStorage(): ModuleStorage & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

let counter = 0
const cacheName = () => `test-tasks-${++counter}-${Date.now()}`

const file = makeFile([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
const text = JSON.stringify(file)

describe('the statuses by task id', () => {
  it('writes only the tasks that changed and reads them back for the file', () => {
    const storage = memoryStorage()
    writeStatusChanges(
      storage,
      'k',
      new Map([
        ['a', 'done'],
        ['c', 'skipped'],
      ]),
      5,
    )
    expect(JSON.parse(storage.getItem(progressKey('k')) ?? '')).toEqual({
      v: 2,
      t: { a: 'd', c: 's' },
      u: 5,
    })
    writeStatusChanges(storage, 'k', new Map([['a', 'open']]))
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['open', 'open', 'skipped'])
  })

  it('keeps the statuses of tasks the open file does not have', () => {
    const storage = memoryStorage()
    writeStatusChanges(storage, 'k', new Map([['gone', 'done']]))
    writeStatusChanges(storage, 'k', new Map([['b', 'ignored']]))
    expect([...readProgress(storage, 'k').byId]).toEqual([
      ['gone', 'done'],
      ['b', 'ignored'],
    ])
  })

  it('moves an entry that does not parse aside instead of overwriting it', () => {
    const storage = memoryStorage()
    storage.setItem(progressKey('k'), '{broken')
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['open', 'open', 'open'])
    writeStatusChanges(storage, 'k', new Map([['a', 'done']]))
    expect(storage.getItem(brokenProgressKey('k'))).toBe('{broken')
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['done', 'open', 'open'])
  })

  it('finds the tasks that changed between two status arrays', () => {
    expect([...changedStatuses(file, ['open', 'done', 'open'], ['done', 'done', 'open'])]).toEqual([
      ['a', 'done'],
    ])
  })
})

describe('the progress of earlier versions (by place)', () => {
  it('reads an entry of an earlier version, which also holds revisions and a generation', async () => {
    const storage = memoryStorage()
    const s = await encodeStatuses(['done', 'open'])
    storage.setItem(
      mirrorKey('k'),
      JSON.stringify({ v: 1, s, l: 4, a: 3, h: 'hash1234', g: 'gen00001' }),
    )
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 2)).toEqual({
      statuses: ['done', 'open'],
    })
  })

  it('ignores progress for another order, another size, or broken text', async () => {
    const storage = memoryStorage()
    await writeLegacyMirror(storage, 'k', 'hash1234', { statuses: ['done', 'open'] })
    expect(await readLegacyMirror(storage, 'k', 'other', 2)).toBeUndefined()
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 5)).toBeUndefined()
    storage.setItem(mirrorKey('k'), '{not json')
    expect(await readLegacyMirror(storage, 'k', 'hash1234', 2)).toBeUndefined()
    expect(await readLegacyMirror(storage, 'missing', 'h', 2)).toBeUndefined()
  })

  it('takes an old entry over by task id once, keeps it, and lets statuses by id win', async () => {
    const storage = memoryStorage()
    await writeLegacyMirror(storage, 'k', orderHash(file), {
      statuses: ['done', 'skipped', 'done'],
    })
    const before = storage.getItem(mirrorKey('k'))
    // a status the new version wrote already wins over the old one
    writeStatusChanges(storage, 'k', new Map([['c', 'ignored']]))
    expect(await mergeLegacy(storage, 'k', file, 1000)).toBe(2)
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['done', 'skipped', 'ignored'])
    expect(readProgress(storage, 'k').recoverUntil).toBe(1000 + RECOVER_DAYS * 86_400_000)
    expect(storage.getItem(mirrorKey('k'))).toBe(before)
    // idempotent: a task set back to open after the take-over stays open on the next start
    writeStatusChanges(storage, 'k', new Map([['a', 'open']]))
    expect(await mergeLegacy(storage, 'k', file, 2000)).toBe(0)
    expect(readStatuses(storage, 'k', file).statuses).toEqual(['open', 'skipped', 'ignored'])
    expect(readProgress(storage, 'k').recoverUntil).toBe(1000 + RECOVER_DAYS * 86_400_000)
  })
})

describe('the file cache', () => {
  const record = { listKey: 'k1', title: 'T', fileName: 'f.geojson', text, savedAt: 1 }

  it('keeps a file by list key and removes it', async () => {
    const cache = createFileCache(cacheName(), true)
    expect(await cache.load('k1')).toBeUndefined()
    await cache.save(record)
    expect(await cache.load('k1')).toEqual(record)
    await cache.remove('k1')
    expect(await cache.load('k1')).toBeUndefined()
  })

  it('is off when disabled (automation): nothing is kept', async () => {
    const cache = createFileCache(cacheName(), false)
    await cache.save(record)
    expect(await cache.load('k1')).toBeUndefined()
  })
})

describe('opening a file', () => {
  it('opens, remembers the file and the list, and restores both on the next visit', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const first = createTasksStore()
    keepStatuses(first, storage)
    expect(await openTaskText({ store: first, storage, cache }, text, 'my.geojson')).toBe(true)
    first.getState().actions.setStatus(1, 'done')
    const { list } = first.getState()
    expect(storage.getItem(LAST_LIST_KEY)).toBe(list!.listKey)

    const second = createTasksStore()
    expect(await restoreLastList({ store: second, storage, cache })).toBe(true)
    expect(second.getState().list?.fileName).toBe('my.geojson')
    expect(second.getState().statuses).toEqual(['open', 'done', 'open'])
  })

  it('takes the statuses of the version before by task id when the tasks changed', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    keepStatuses(store, storage)
    await openTaskText({ store, storage, cache }, text, 'a.geojson')
    store.getState().actions.setStatus(0, 'done')
    store.getState().actions.setStatus(2, 'ignored')
    // a regenerated list: b is gone, d is new, the order changed
    const changed = JSON.stringify(makeFile([{ id: 'd' }, { id: 'c' }, { id: 'a' }]))
    const again = createTasksStore()
    const told: number[] = []
    await openTaskText(
      { store: again, storage, cache, onCarried: ({ count }) => told.push(count) },
      changed,
      'a.geojson',
    )
    expect(again.getState().statuses).toEqual(['open', 'ignored', 'done'])
    expect(told).toEqual([2])
  })

  it('opening the same list again, from a file in another order, keeps every status', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    keepStatuses(store, storage)
    await openTaskText({ store, storage, cache }, text, 'a.geojson')
    store.getState().actions.setStatus(0, 'done')
    store.getState().actions.setStatus(1, 'skipped')
    // the same tasks reloaded many times, in another order, with the file cache lost in between
    for (let round = 0; round < 3; round++) {
      const reordered = JSON.stringify(makeFile([{ id: 'c' }, { id: 'b' }, { id: 'a' }]))
      const lostCache = createFileCache(cacheName(), true)
      await openTaskText({ store, storage, cache: lostCache }, reordered, 'a.geojson')
      expect(store.getState().statuses).toEqual(['open', 'skipped', 'done'])
      await openTaskText({ store, storage, cache: lostCache }, text, 'a.geojson')
      expect(store.getState().statuses).toEqual(['done', 'skipped', 'open'])
    }
  })

  it('takes over the progress of an earlier version when the list is opened', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    await openTaskText({ store, storage, cache }, text, 'a.geojson')
    const { listKey, orderHash: hash } = store.getState().list!
    await writeLegacyMirror(storage, listKey, hash, { statuses: ['open', 'done', 'ignored'] })
    const again = createTasksStore()
    await openTaskText({ store: again, storage, cache }, text, 'a.geojson')
    expect(again.getState().statuses).toEqual(['open', 'done', 'ignored'])
  })

  it('starts all open when the version before had no progress', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    await openTaskText({ store: createTasksStore(), storage, cache }, text, 'a.geojson')
    const changed = JSON.stringify(makeFile([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]))
    const again = createTasksStore()
    await openTaskText({ store: again, storage, cache }, changed, 'a.geojson')
    expect(again.getState().statuses).toEqual(['open', 'open', 'open', 'open'])
  })

  it('forgets a list: its file, its progress and the pointer to it', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    await openTaskText({ store, storage, cache }, text, 'a.geojson')
    const { listKey } = store.getState().list!
    storage.setItem(mirrorKey(listKey), '{}')
    storage.setItem(progressKey(listKey), '{}')
    await forgetList({ storage, cache }, listKey)
    expect(await cache.load(listKey)).toBeUndefined()
    expect(storage.getItem(mirrorKey(listKey))).toBeNull()
    expect(storage.getItem(progressKey(listKey))).toBeNull()
    expect(storage.getItem(LAST_LIST_KEY)).toBeNull()
  })

  it('lists the kept files newest first, without their text', async () => {
    const cache = createFileCache(cacheName(), true)
    await cache.save({ listKey: 'k1', title: 'One', fileName: 'one.json', text: '{}', savedAt: 1 })
    await cache.save({ listKey: 'k2', title: 'Two', fileName: 'two.json', text: '{}', savedAt: 2 })
    expect(await cache.list()).toEqual([
      { listKey: 'k2', title: 'Two', fileName: 'two.json', savedAt: 2 },
      { listKey: 'k1', title: 'One', fileName: 'one.json', savedAt: 1 },
    ])
  })

  it('reports the first errors of an invalid file and keeps the open list', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    await openTaskText({ store, storage, cache }, text, 'ok.geojson')
    const bad = JSON.stringify({ type: 'FeatureCollection', features: [] })
    expect(await openTaskText({ store, storage, cache }, bad, 'bad.geojson')).toBe(false)
    const state = store.getState()
    expect(state.error?.fileName).toBe('bad.geojson')
    expect(state.error?.errors.length).toBeGreaterThan(0)
    expect(state.list?.fileName).toBe('ok.geojson')
    expect(await openTaskText({ store, storage, cache }, '{nope', 'x')).toBe(false)
    expect(store.getState().error?.errors[0]?.message).toContain('Not valid JSON')
  })

  it('remembers nothing under automation (empty storage and cache)', async () => {
    const store = createTasksStore()
    const cache = createFileCache(cacheName(), false)
    const storage: ModuleStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    await openTaskText({ store, storage, cache }, text, 'x.geojson')
    expect(await restoreLastList({ store: createTasksStore(), storage, cache })).toBe(false)
  })

  it('opens the fixture file', async () => {
    const fixture = await Bun.file(
      new URL('../../../fixtures/tasks/small.tasks.geojson', import.meta.url),
    ).text()
    const store = createTasksStore()
    const storage = memoryStorage()
    expect(
      await openTaskText(
        { store, storage, cache: createFileCache(cacheName(), false) },
        fixture,
        'small',
      ),
    ).toBe(true)
    const state = store.getState()
    expect(state.statuses).toHaveLength(40)
    expect(state.list?.refs.size).toBeGreaterThan(0)
    expect(state.list?.geojson.features).toHaveLength(40)
  })
})

describe('a newer file wins', () => {
  it('a file that finishes after a newer one started is not opened', async () => {
    const storage = memoryStorage()
    const cache = createFileCache(cacheName(), true)
    const store = createTasksStore()
    const deps = { store, storage, cache }
    const older = store.getState().actions.start('a.geojson')
    const newer = store.getState().actions.start('b.geojson')
    const a = JSON.stringify(makeFile([{ id: 'a1' }], 'list-a'))
    const b = JSON.stringify(makeFile([{ id: 'b1' }, { id: 'b2' }], 'list-b'))
    expect(await openTaskText(deps, b, 'b.geojson', { request: newer })).toBe(true)
    expect(await openTaskText(deps, a, 'a.geojson', { request: older })).toBe(false)
    expect(store.getState().list?.fileName).toBe('b.geojson')
  })
})
