import { describe, expect, it } from 'bun:test'
import type { Editor } from '@osm-editor-kit/maid-core'
import { type Action, Graph } from '@osm-editor-kit/maid-model'
import { buildTable, type TableView } from './table.ts'
import { sceneOf, type TestWay } from './test-graph.ts'
import { applyPlan, changedKeysOf, actionsOf, cellPlan } from './write.ts'

type History = Editor['history']

function view(graph: Graph, selected: string[]): TableView {
  const model = buildTable(graph, selected, { maxPerSide: 3, isReadOnly: () => false })
  if (model.kind !== 'table') throw new Error('expected a table')
  return model
}

const road: TestWay[] = [
  { id: 'w1', nodes: ['n1', 'n2'], tags: { highway: 'residential', surface: 'asphalt' } },
  { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'residential', name: 'Mitte' } },
  { id: 'w3', nodes: ['n3', 'n4'], tags: { highway: 'residential' } },
]

/** A history stand-in that records what was performed and committed */
function recorder() {
  const performed: Action[][] = []
  const commits: { annotation?: unknown; selectedIDs?: unknown }[] = []
  const history = {
    perform: (...actions: Action[]) => performed.push(actions),
    commit: (options: { annotation?: unknown; selectedIDs?: unknown }) => commits.push(options),
  }
  return { history: history as unknown as History, performed, commits }
}

describe('actionsOf and applyPlan', () => {
  it('turns a cell write into one action that changes only that key', () => {
    const graph = sceneOf(road)
    const model = view(graph, ['w2'])
    const column = model.columns.find((item) => item.id === 'w1')
    if (!column) throw new Error('no column')
    const plan = cellPlan(column, 'surface', 'paving_stones')
    const actions = actionsOf(graph, plan.ok ? plan.changes : [])
    expect(actions).toHaveLength(1)
    const next = actions.reduce<Graph>((state, action) => action(state), new Graph(graph))
    expect(next.entity('w1').tags).toEqual({ highway: 'residential', surface: 'paving_stones' })
  })

  it('removes a key when the value is cleared', () => {
    const graph = sceneOf(road)
    const model = view(graph, ['w2'])
    const column = model.columns.find((item) => item.id === 'w1')
    if (!column) throw new Error('no column')
    const plan = cellPlan(column, 'surface', undefined)
    const actions = actionsOf(graph, plan.ok ? plan.changes : [])
    const next = actions.reduce<Graph>((state, action) => action(state), new Graph(graph))
    expect(next.entity('w1').tags).toEqual({ highway: 'residential' })
  })

  it('performs the actions and commits once, with the annotation', () => {
    const graph = sceneOf(road)
    const model = view(graph, ['w2'])
    const column = model.columns.find((item) => item.id === 'w1')
    if (!column) throw new Error('no column')
    const { history, performed, commits } = recorder()
    const result = applyPlan(
      history,
      graph,
      cellPlan(column, 'surface', 'gravel'),
      'Changed surface on w1',
      ['w2'],
    )
    expect(result).toEqual({ ok: true, changed: 1 })
    expect(performed).toHaveLength(1)
    expect(commits).toEqual([{ annotation: 'Changed surface on w1', selectedIDs: ['w2'] }])
  })

  it('performs nothing for a refused plan', () => {
    const graph = sceneOf(road)
    const model = buildTable(graph, ['w2'], { maxPerSide: 3, isReadOnly: (id) => id === 'w1' })
    if (model.kind !== 'table') throw new Error('expected a table')
    const column = model.columns.find((item) => item.id === 'w1')
    if (!column) throw new Error('no column')
    const { history, performed, commits } = recorder()
    const result = applyPlan(history, graph, cellPlan(column, 'surface', 'gravel'), 'x', ['w2'])
    expect(result).toEqual({ ok: false, ids: ['w1'] })
    expect(performed).toHaveLength(0)
    expect(commits).toHaveLength(0)
  })

  it('commits nothing when the plan changes nothing', () => {
    const graph = sceneOf(road)
    const model = view(graph, ['w2'])
    const column = model.columns.find((item) => item.id === 'w2')
    if (!column) throw new Error('no column')
    const { history, commits } = recorder()
    const result = applyPlan(history, graph, cellPlan(column, 'name', 'Mitte'), 'x', ['w2'])
    expect(result).toEqual({ ok: true, changed: 0 })
    expect(commits).toHaveLength(0)
  })
})

describe('changedKeysOf', () => {
  it('finds the keys that differ from the base data, removed keys included', () => {
    const base = sceneOf(road)
    const edited = sceneOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: { highway: 'residential', surface: 'gravel' } },
      { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'residential' } },
    ])
    const column = view(edited, ['w2']).columns.find((item) => item.id === 'w1')
    if (!column) throw new Error('no column')
    expect([...changedKeysOf(base, column)].sort()).toEqual(['surface'])
    const w2 = view(edited, ['w2']).columns.find((item) => item.id === 'w2')
    if (!w2) throw new Error('no column')
    expect([...changedKeysOf(base, w2)].sort()).toEqual(['name'])
  })
})
