import { describe, expect, it } from 'bun:test'
import { createWayTableStore, MAX_PER_SIDE_LIMIT } from './way-table-store.ts'

describe('the way table store', () => {
  it('starts with the module default and nothing chosen', () => {
    const store = createWayTableStore(3)
    const state = store.getState()
    expect(state.defaultLimit).toBe(3)
    expect(state.limits).toEqual({})
    expect(state.choices).toEqual({})
    expect(state.onlyDiffering).toBe(false)
  })

  it('shows three more per reference, up to the limit, and keeps the others apart', () => {
    const store = createWayTableStore(3)
    const { actions } = store.getState()
    actions.showMore('w1')
    expect(store.getState().limits).toEqual({ w1: 6 })
    actions.showMore('w1')
    actions.showMore('w1')
    expect(store.getState().limits.w1).toBe(MAX_PER_SIDE_LIMIT)
    expect(store.getState().limits.w2).toBeUndefined()
  })

  it('remembers a junction choice per reference and forgets it', () => {
    const store = createWayTableStore(3)
    const { actions } = store.getState()
    actions.choose('w1', 'n2', 'w4')
    actions.choose('w1', 'n5', 'w6')
    actions.choose('w9', 'n2', 'w8')
    expect(store.getState().choices.w1).toEqual({ n2: 'w4', n5: 'w6' })
    actions.forgetChoices('w1')
    expect(store.getState().choices.w1).toBeUndefined()
    expect(store.getState().choices.w9).toEqual({ n2: 'w8' })
  })

  it('toggles the differing rows and the folded groups', () => {
    const store = createWayTableStore(3)
    const { actions } = store.getState()
    actions.toggleOnlyDiffering()
    actions.toggleGroup('cycleway')
    expect(store.getState().onlyDiffering).toBe(true)
    expect(store.getState().folded).toEqual({ cycleway: true })
    actions.toggleGroup('cycleway')
    expect(store.getState().folded.cycleway).toBe(false)
  })
})
