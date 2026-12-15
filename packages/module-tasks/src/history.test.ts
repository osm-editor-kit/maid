import { describe, expect, it } from 'bun:test'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { actionChangeTags, EditHistory, ModelContext, OsmNode } from '@osm-editor-kit/maid-model'
import { orderHash } from '@osm-editor-kit/maid-tasks'
import { followHistory, recoverFromData } from './history.ts'
import {
  keepStatuses,
  mergeLegacy,
  readStatuses,
  writeLegacyMirror,
  writeStatusChanges,
} from './local.ts'
import { createTasksStore } from './store.ts'
import { makeFile } from './test-support.ts'

function memoryStorage(): ModuleStorage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

// three tasks on n1, n2, n3; each offers "surface=asphalt, remove note"
const file = makeFile([
  { id: 'a', osm: ['node/1'], options: true },
  { id: 'b', osm: ['node/2'], options: true },
  { id: 'c', osm: ['node/3'], options: true },
])

function setUp() {
  const context = new ModelContext()
  const history = new EditHistory(context)
  history.merge(
    [1, 2, 3].map(
      (n) => new OsmNode(context, { id: `n${n}`, loc: [13 + n / 1000, 52], tags: { note: 'x' } }),
    ),
  )
  const storage = memoryStorage()
  const store = createTasksStore()
  keepStatuses(store, storage)
  store.getState().actions.open({ file, fileName: 'f.geojson' })
  followHistory(store, history)
  const listKey = store.getState().list!.listKey
  return { context, history, storage, store, listKey }
}

/** What TaskContent does on Apply: the edit, then the task done and remembered as applied */
function apply(setup: ReturnType<typeof setUp>, index: number) {
  const { history, store } = setup
  const id = `n${index + 1}`
  history.perform(actionChangeTags(id, { surface: 'asphalt' }))
  history.commit({ annotation: 'Fix it', selectedIDs: [id] })
  store.getState().actions.setStatus(index, 'done')
  store.getState().actions.addApplied({
    index,
    optionId: 'fix',
    change: {
      kind: 'tag',
      entityIds: [id],
      option: { set: { surface: 'asphalt' }, remove: ['note'] },
    },
    before: 'open',
  })
}

describe('saving keeps the statuses', () => {
  it('undo still takes back a status Apply set', () => {
    const setup = setUp()
    apply(setup, 0)
    setup.history.undo()
    expect(setup.store.getState().statuses).toEqual(['open', 'open', 'open'])
    setup.history.redo()
    expect(setup.store.getState().statuses).toEqual(['done', 'open', 'open'])
  })

  it('an upload (the history reset) keeps every applied task done, in the store and in the storage', () => {
    const setup = setUp()
    apply(setup, 0)
    apply(setup, 2)
    setup.store.getState().actions.setStatus(1, 'skipped')
    // what save.ts does after an upload
    setup.history.reset()
    expect(setup.store.getState().statuses).toEqual(['done', 'skipped', 'done'])
    expect(setup.store.getState().applied).toEqual([])
    expect(readStatuses(setup.storage, setup.listKey, file).statuses).toEqual([
      'done',
      'skipped',
      'done',
    ])
  })

  it('many saves and a new session: the statuses are still there', () => {
    const setup = setUp()
    for (const index of [0, 1, 2]) {
      apply(setup, index)
      setup.history.reset()
      // the map loads again after the upload, with the uploaded tags
      setup.history.merge(
        [1, 2, 3].map(
          (n) =>
            new OsmNode(setup.context, {
              id: `n${n}`,
              loc: [13 + n / 1000, 52],
              tags: n <= index + 1 ? { surface: 'asphalt' } : { note: 'x' },
            }),
        ),
      )
      // undo after the save has nothing to take back
      setup.history.undo()
    }
    expect(setup.store.getState().statuses).toEqual(['done', 'done', 'done'])
    // the next day: a new store opens the same list
    const next = createTasksStore()
    next
      .getState()
      .actions.open(
        { file, fileName: 'f.geojson' },
        readStatuses(setup.storage, setup.listKey, file),
      )
    expect(next.getState().statuses).toEqual(['done', 'done', 'done'])
  })
})

describe('getting back statuses an upload reset', () => {
  it('sets open tasks done whose change is in the downloaded data, for a list of an earlier version', async () => {
    const setup = setUp()
    const { history, storage, store, listKey, context } = setup
    // an earlier version kept "all open" after the upload reset them; task b was ignored
    await writeLegacyMirror(storage, listKey, orderHash(file), {
      statuses: ['open', 'ignored', 'open'],
    })
    await mergeLegacy(storage, listKey, file, 1000)
    store
      .getState()
      .actions.open({ file, fileName: 'f.geojson' }, readStatuses(storage, listKey, file))
    // a new visit: no data loaded yet
    history.reset()
    const told: number[] = []
    recoverFromData(
      store,
      storage,
      history,
      store.getState().list!,
      (n) => told.push(n),
      () => 2000,
    )
    // nothing of the data shows the fix yet
    expect(store.getState().statuses).toEqual(['open', 'ignored', 'open'])
    // the server's data: n1 has the fix (uploaded before), n2 too but b is ignored, n3 not
    history.merge([
      new OsmNode(context, { id: 'n1', loc: [13, 52], tags: { surface: 'asphalt' }, v: 2 }),
      new OsmNode(context, { id: 'n2', loc: [13, 52], tags: { surface: 'asphalt' }, v: 2 }),
    ])
    expect(store.getState().statuses).toEqual(['done', 'ignored', 'open'])
    expect(told).toEqual([1])
    expect(readStatuses(storage, listKey, file).statuses).toEqual(['done', 'ignored', 'open'])
  })

  it('does nothing for a list made after the fix, or after the recovery time', async () => {
    const setup = setUp()
    const { history, storage, store, listKey, context } = setup
    const fixed = new OsmNode(context, { id: 'n1', loc: [13, 52], tags: { surface: 'asphalt' } })
    history.reset()
    const told: number[] = []
    // no earlier version: no recovery
    writeStatusChanges(storage, listKey, new Map([['b', 'done']]))
    recoverFromData(store, storage, history, store.getState().list!, (n) => told.push(n))
    history.merge([fixed])
    expect(store.getState().statuses[0]).toBe('open')
    // an earlier version, but long ago
    await writeLegacyMirror(storage, listKey, orderHash(file), {
      statuses: ['open', 'open', 'open'],
    })
    await mergeLegacy(storage, listKey, file, 0)
    recoverFromData(
      store,
      storage,
      history,
      store.getState().list!,
      (n) => told.push(n),
      () => Number.MAX_SAFE_INTEGER,
    )
    expect(store.getState().statuses[0]).toBe('open')
    expect(told).toEqual([])
  })
})
