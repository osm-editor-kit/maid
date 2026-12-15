import { describe, expect, it } from 'bun:test'
import { goToTask } from './navigate.ts'
import { makeFile, openedStore } from './test-support.ts'

describe('goToTask', () => {
  const file = makeFile([{ id: 'two', osm: ['way/1', 'way/2'] }, { id: 'none' }])
  const run = (index: number, gone?: (id: string) => boolean) => {
    const store = openedStore(file)
    const selected: unknown[] = []
    goToTask({ store, select: (each) => selected.push(each), gone }, index)
    return { current: store.getState().current, selected }
  }

  it('selects the first element of the task', () => {
    expect(run(0)).toEqual({ current: 0, selected: ['w1'] })
  })
  it('passes over an element that is gone, and clears the selection when all are', () => {
    expect(run(0, (id) => id === 'w1').selected).toEqual(['w2'])
    expect(run(0, () => true).selected).toEqual([null])
  })
  it('leaves the selection alone for a task without elements', () => {
    expect(run(1, () => true)).toEqual({ current: 1, selected: [] })
  })
})
