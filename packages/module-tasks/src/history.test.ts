import { describe, expect, it } from 'bun:test'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { actionChangeTags, EditHistory, ModelContext, OsmNode } from '@osm-editor-kit/maid-model'
import { followHistory } from './history.ts'
import { keepStatuses, readStatuses } from './local.ts'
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
