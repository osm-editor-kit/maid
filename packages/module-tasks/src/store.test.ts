import { describe, expect, it } from 'bun:test'
import { countStatuses, nextOpenIndex, previousIndex, visibleIndexes } from './list.ts'
import { createTasksStore, withStatus, EMPTY_STATE } from './store.ts'
import { makeFile, openedStore } from './test-support.ts'

const file = makeFile([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }])

describe('open', () => {
  it('starts all open on the first task', () => {
    const state = openedStore(file).getState()
    expect(state.statuses).toEqual(['open', 'open', 'open', 'open'])
    expect(state.current).toBe(0)
    expect(state.list?.listKey).toHaveLength(8)
    expect(state.list?.geojson.features).toHaveLength(4)
  })

  it('takes saved progress of the same size and ignores one of another size', () => {
    const store = createTasksStore()
    store
      .getState()
      .actions.open({ file, fileName: 'x' }, { statuses: ['done', 'open', 'open', 'skipped'] })
    const state = store.getState()
    expect(state.statuses[0]).toBe('done')
    // the first open task is current
    expect(state.current).toBe(1)
    store.getState().actions.open({ file, fileName: 'x' }, { statuses: ['done'] })
    expect(store.getState().statuses).toEqual(['open', 'open', 'open', 'open'])
  })

  it('clears an earlier error and the loading mark', () => {
    const store = createTasksStore()
    store.getState().actions.start('f')
    store.getState().actions.fail({ fileName: 'f', errors: [{ path: '$', message: 'x' }] })
    expect(store.getState().loading).toBeUndefined()
    store.getState().actions.open({ file, fileName: 'f' })
    expect(store.getState().error).toBeUndefined()
  })
})

describe('status changes', () => {
  it('copies the array', () => {
    const state = openedStore(file).getState()
    const change = withStatus(state, 1, 'done')
    expect(change?.statuses).not.toBe(state.statuses)
    expect(change?.statuses?.[1]).toBe('done')
    expect(state.statuses[1]).toBe('open')
  })

  it('does nothing for the same status or an index outside the list', () => {
    const state = openedStore(file).getState()
    expect(withStatus(state, 1, 'open')).toBeUndefined()
    expect(withStatus(state, 9, 'done')).toBeUndefined()
    expect(withStatus(state, -1, 'done')).toBeUndefined()
  })
})

describe('counts, filter and next open task', () => {
  const statuses = ['done', 'open', 'ignored', 'open', 'skipped'] as const
  it('counts each status', () => {
    expect(countStatuses(statuses)).toEqual({ open: 2, done: 1, ignored: 1, skipped: 1, total: 5 })
  })
  it('filters in the order of the list', () => {
    const order = [3, 0, 1, 4, 2]
    expect(visibleIndexes(statuses, 'all', order)).toEqual(order)
    expect(visibleIndexes(statuses, 'open', order)).toEqual([3, 1])
    expect(visibleIndexes(statuses, 'done', order)).toEqual([0])
    expect(visibleIndexes([], 'open', [])).toEqual([])
  })
  it('finds the next open task in the order of the list, wrapping round', () => {
    const order = [3, 0, 1, 4, 2]
    expect(nextOpenIndex(statuses, null, order)).toBe(3)
    expect(nextOpenIndex(statuses, 3, order)).toBe(1)
    expect(nextOpenIndex(statuses, 1, order)).toBe(3)
    expect(nextOpenIndex(['done', 'done'], 0, [1, 0])).toBeUndefined()
    expect(nextOpenIndex(['open'], 0, [0])).toBe(0)
    expect(nextOpenIndex([], null, [])).toBeUndefined()
  })
})

describe('the order of the list and "Previous"', () => {
  it('starts near the start point and is the first open task there', () => {
    const store = createTasksStore()
    // the tasks lie from west to east: from the east, the last one comes first
    store
      .getState()
      .actions.open(
        { file, fileName: 'x' },
        { statuses: ['open', 'open', 'open', 'done'], start: [13.1, 52] },
      )
    expect(store.getState().order).toEqual([3, 2, 1, 0])
    expect(store.getState().current).toBe(2)
  })
  it('keeps the order while tasks are done, and changes it only when asked', () => {
    const store = openedStore(file)
    const { actions, order } = store.getState()
    actions.setStatus(1, 'done')
    actions.setCurrent(3)
    actions.setFilter('open')
    expect(store.getState().order).toBe(order)
    actions.sortFrom([13.1, 52])
    expect(store.getState().order).toEqual([3, 2, 1, 0])
    // the task at work stays the current one
    expect(store.getState().current).toBe(3)
  })
  it('goes back through the tasks worked on, whatever their status, then up the list', () => {
    const store = openedStore(file)
    const { actions } = store.getState()
    actions.setCurrent(3)
    actions.setStatus(3, 'done')
    actions.setCurrent(3) // the same task again is no step
    actions.setCurrent(1)
    expect(actions.goBack()).toBe(3)
    expect(actions.goBack()).toBe(0)
    // the first row, and nothing before it
    expect(actions.goBack()).toBeUndefined()
    expect(store.getState().current).toBe(0)
    expect(previousIndex([], 2, [0, 1, 2, 3])).toBe(1)
  })
})

describe('close', () => {
  it('goes back to the empty state', () => {
    const store = openedStore(file)
    store.getState().actions.setStatus(0, 'done')
    store.getState().actions.close()
    expect(store.getState()).toMatchObject({ ...EMPTY_STATE, actions: expect.anything() })
  })
})

describe('folded descriptions', () => {
  it('fold for the whole list and start open for a list this tab has not folded', () => {
    const store = openedStore(file)
    expect(store.getState().descriptionsFolded).toBe(false)
    store.getState().actions.setDescriptionsFolded(true)
    expect(store.getState().descriptionsFolded).toBe(true)
    store.getState().actions.setDescriptionsFolded(false)
    expect(store.getState().descriptionsFolded).toBe(false)
  })
})

describe('applied tasks follow undo and redo', () => {
  it('undo takes the status back, redo sets done again, a later change by hand stays', () => {
    const store = openedStore(file)
    const { actions } = store.getState()
    actions.addApplied({
      index: 0,
      optionId: 'o1',
      change: { kind: 'tag', entityIds: ['w1'], option: { set: { a: 'b' } } },
      before: 'open',
    })
    actions.setStatus(0, 'done')
    actions.followApplied(() => false)
    expect(store.getState().statuses[0]).toBe('open')
    actions.followApplied(() => true)
    expect(store.getState().statuses[0]).toBe('done')
    actions.setStatus(0, 'ignored')
    actions.followApplied(() => false)
    expect(store.getState().statuses[0]).toBe('ignored')
  })
})
