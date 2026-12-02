import { describe, expect, it } from 'bun:test'
import type { State } from '@osm-editor-kit/maid-merge'
import {
  actionChangeTags,
  actionDeleteNode,
  EditHistory,
  ModelContext,
  OsmNode,
  OsmWay,
} from '@osm-editor-kit/maid-model'
import {
  adjustForServer,
  conflictInputs,
  idsToCheck,
  isVersionConflict,
  mergeAction,
  missingNodes,
  multiFetchUrls,
  resolveConflicts,
  serverStates,
} from './conflicts.ts'
import { toOsmChange, type OsmChange } from './osm-change.ts'

/** An error as osm-api throws it for an answer that is not ok: the server's text, the status as `cause` */
const apiError = (status: number, text: string) =>
  Object.assign(new Error(`OSM API: ${text}`), { cause: status })

describe('isVersionConflict', () => {
  const cases: [string, unknown, boolean][] = [
    [
      '409 with a version mismatch',
      apiError(409, 'Version mismatch: Provided 3, server had: 4 of Node 1'),
      true,
    ],
    ['409 for a closed changeset', apiError(409, 'The changeset 7 was closed at …'), false],
    ['another status', apiError(412, 'Precondition failed: Node 1 is still used'), false],
    ['a network error', new TypeError('Failed to fetch'), false],
    ['not an error', 'Version mismatch', false],
  ]
  for (const [name, error, expected] of cases)
    it(name, () => expect(isVersionConflict(error)).toBe(expected))
})

/**
 * A history: n1 (bench, v3), n2 and n3 (v1), w4 (path over n2 and n3, v2), all loaded from the server. The test then
 * edits on top of it as a person would.
 */
function setUp() {
  const context = new ModelContext()
  const history = new EditHistory(context)
  history.merge([
    new OsmNode(context, { id: 'n1', loc: [13.4, 52.4], version: 3, tags: { amenity: 'bench' } }),
    new OsmNode(context, { id: 'n2', loc: [13.41, 52.4], version: 1, tags: {} }),
    new OsmNode(context, { id: 'n3', loc: [13.42, 52.4], version: 1, tags: {} }),
    new OsmWay(context, {
      id: 'w4',
      nodes: ['n2', 'n3'],
      version: 2,
      tags: { highway: 'path' },
    }),
  ])
  const edit = (action: Parameters<EditHistory['perform']>[0], annotation: string) => {
    history.perform(action)
    history.commit({ annotation, selectedIDs: [] })
  }
  return { context, history, edit }
}

const change = (history: EditHistory): OsmChange => toOsmChange(history.changes())

describe('which elements to check, and how', () => {
  it('the changed and deleted elements that are on the server, by type', () => {
    const { history, context, edit } = setUp()
    edit(actionChangeTags('n1', { amenity: 'bench', backrest: 'no' }), 'Tagged')
    edit(actionChangeTags('w4', { highway: 'footway' }), 'Tagged')
    edit((graph) => graph.replace(new OsmNode(context, { loc: [13, 52], tags: {} })), 'Added')
    expect(idsToCheck(change(history))).toEqual({ node: [1], way: [4], relation: [] })
  })

  it('the multi fetch URLs, 150 ids each', () => {
    const ids = Array.from({ length: 151 }, (_, i) => i + 1)
    const urls = multiFetchUrls('https://api.example', { node: ids, way: [4], relation: [] })
    expect(urls).toHaveLength(3)
    expect(urls[0]).toStartWith('https://api.example/api/0.6/nodes.json?nodes=1,2,')
    expect(urls[1]).toBe('https://api.example/api/0.6/nodes.json?nodes=151')
    expect(urls[2]).toBe('https://api.example/api/0.6/ways.json?ways=4')
  })

  it('the server states: an element, and a deleted one with the version of its deletion', () => {
    const states = serverStates([
      { type: 'node', id: 1, version: 4, lat: 52.4, lon: 13.4, tags: { amenity: 'bench' } },
      { type: 'way', id: 4, version: 3, visible: false },
    ])
    expect(states.get('n1')).toEqual({
      type: 'node',
      id: 1,
      version: 4,
      lat: 52.4,
      lon: 13.4,
      tags: { amenity: 'bench' },
    })
    expect(states.get('w4')).toEqual({ deleted: true, version: 3 })
  })
})

describe('conflictInputs: what differs from the version that was loaded', () => {
  it('a newer server version is a conflict; the same version is none', () => {
    const { history, edit } = setUp()
    edit(actionChangeTags('n1', { amenity: 'bench', backrest: 'no' }), 'Tagged')
    edit(actionChangeTags('w4', { highway: 'footway' }), 'Tagged')
    const known = serverStates([
      {
        type: 'node',
        id: 1,
        version: 4,
        lat: 52.4,
        lon: 13.4,
        tags: { amenity: 'bench', colour: 'red' },
      },
      { type: 'way', id: 4, version: 2, nodes: [2, 3], tags: { highway: 'path' } },
    ])
    const inputs = conflictInputs(history, known)
    expect(inputs.map((input) => input.key)).toEqual(['n1'])
    expect(inputs[0]).toMatchObject({
      base: { version: 3, tags: { amenity: 'bench' } },
      mine: { version: 3, tags: { amenity: 'bench', backrest: 'no' } },
      theirs: { version: 4 },
    })
  })

  it('a deletion here is mine as deleted', () => {
    const { history, edit } = setUp()
    edit(actionDeleteNode('n1'), 'Deleted')
    const known = serverStates([
      { type: 'node', id: 1, version: 4, lat: 52.4, lon: 13.4, tags: { amenity: 'bench' } },
    ])
    expect(conflictInputs(history, known)[0]).toMatchObject({ key: 'n1', mine: { deleted: true } })
  })
})

describe('resolveConflicts and mergeAction: the result as one undo step', () => {
  it('a tag changed on both sides in different keys: merged without a question, one undo step', () => {
    const { history, context, edit } = setUp()
    edit(actionChangeTags('n1', { amenity: 'bench', backrest: 'no' }), 'Tagged')
    const known = serverStates([
      {
        type: 'node',
        id: 1,
        version: 4,
        lat: 52.4,
        lon: 13.4,
        tags: { amenity: 'bench', colour: 'red' },
      },
    ])
    const resolution = resolveConflicts(conflictInputs(history, known), {})
    expect(resolution.questions).toEqual([])
    expect(resolution.complete).toBe(true)
    expect(resolution.notes).toEqual([
      { element: 'n1', code: 'server_tags', values: { keys: 'colour' } },
    ])
    const steps = history.index
    history.perform(mergeAction(resolution, context))
    history.commit({ annotation: 'Merged', selectedIDs: [] })
    expect(history.index).toBe(steps + 1)
    const merged = history.staging.graph.entity('n1')
    expect(merged.tags).toEqual({ amenity: 'bench', backrest: 'no', colour: 'red' })
    expect(merged.version).toBe(4)
    // the upload now carries the server's version
    expect(change(history).modify[0]).toMatchObject({ id: 1, version: 4 })
    history.undo()
    expect(history.staging.graph.entity('n1').tags).toEqual({ amenity: 'bench', backrest: 'no' })
    expect(history.staging.graph.entity('n1').version).toBe(3)
  })

  it('the same key on both sides: a question; answered, it is written', () => {
    const { history, context, edit } = setUp()
    edit(actionChangeTags('n1', { amenity: 'bench', colour: 'green' }), 'Tagged')
    const known = serverStates([
      {
        type: 'node',
        id: 1,
        version: 4,
        lat: 52.4,
        lon: 13.4,
        tags: { amenity: 'bench', colour: 'red' },
      },
    ])
    const inputs = conflictInputs(history, known)
    const open = resolveConflicts(inputs, {})
    expect(open.complete).toBe(false)
    expect(open.questions).toMatchObject([
      { element: 'n1', id: 'n1:tag:colour', kind: 'tag', mine: 'green', theirs: 'red' },
    ])
    const answered = resolveConflicts(inputs, { 'n1:tag:colour': 'theirs' })
    expect(answered.complete).toBe(true)
    history.perform(mergeAction(answered, context))
    history.commit({ annotation: 'Merged', selectedIDs: [] })
    expect(history.staging.graph.entity('n1').tags).toEqual({ amenity: 'bench', colour: 'red' })
    // nothing of mine is left: the upload leaves the element out
    expect(adjustForServer(change(history), known).modify).toEqual([])
  })

  it('deleted on the server, edited here, answered with theirs: gone here too, and out of its way', () => {
    const { history, context, edit } = setUp()
    edit(actionChangeTags('n2', { barrier: 'gate' }), 'Tagged')
    const known = serverStates([{ type: 'node', id: 2, version: 2, visible: false }])
    const inputs = conflictInputs(history, known)
    expect(resolveConflicts(inputs, {}).questions).toMatchObject([
      { id: 'n2:existence', mine: 'edited', theirs: 'deleted' },
    ])
    history.perform(mergeAction(resolveConflicts(inputs, { 'n2:existence': 'theirs' }), context))
    history.commit({ annotation: 'Merged', selectedIDs: [] })
    expect(history.staging.graph.hasEntity('n2')).toBeUndefined()
    expect((history.staging.graph.entity('w4') as OsmWay).nodes).toEqual(['n3'])
    // the server deleted it already: the upload does not delete it again
    const adjusted = adjustForServer(change(history), known)
    expect(adjusted.delete).toEqual([])
    expect(adjusted.modify.map((element) => element.id)).toEqual([4])
  })

  it('deleted here, edited there, answered with theirs: back, at the server version', () => {
    const { history, context, edit } = setUp()
    edit(actionDeleteNode('n1'), 'Deleted')
    const known = serverStates([
      {
        type: 'node',
        id: 1,
        version: 4,
        lat: 52.4,
        lon: 13.4,
        tags: { amenity: 'bench', colour: 'red' },
      },
    ])
    const inputs = conflictInputs(history, known)
    history.perform(mergeAction(resolveConflicts(inputs, { 'n1:existence': 'theirs' }), context))
    history.commit({ annotation: 'Merged', selectedIDs: [] })
    const back = history.staging.graph.entity('n1') as OsmNode
    expect(back.tags).toEqual({ amenity: 'bench', colour: 'red' })
    expect(back.version).toBe(4)
    expect(adjustForServer(change(history), known)).toEqual({ create: [], modify: [], delete: [] })
  })

  it('deleted here, only the version went up there: the delete carries the server version', () => {
    const { history, edit } = setUp()
    edit(actionDeleteNode('n1'), 'Deleted')
    const known = serverStates([
      { type: 'node', id: 1, version: 4, lat: 52.4, lon: 13.4, tags: { amenity: 'bench' } },
    ])
    const resolution = resolveConflicts(conflictInputs(history, known), {})
    expect(resolution.questions).toEqual([])
    expect(adjustForServer(change(history), known).delete).toMatchObject([{ id: 1, version: 4 }])
  })

  it('a way whose server version has a node that is not loaded: that node is missing', () => {
    const { history, edit } = setUp()
    edit(actionChangeTags('w4', { highway: 'footway' }), 'Tagged')
    const known = serverStates([
      { type: 'way', id: 4, version: 3, nodes: [2, 3, 9], tags: { highway: 'path' } },
    ])
    const resolution = resolveConflicts(conflictInputs(history, known), {})
    expect(missingNodes(resolution, history.staging.graph)).toEqual([9])
  })
})

describe('adjustForServer', () => {
  it('leaves an upload alone when nothing is known', () => {
    const { history, edit } = setUp()
    edit(actionChangeTags('n1', { amenity: 'bench', backrest: 'no' }), 'Tagged')
    const known = new Map<string, State>()
    expect(adjustForServer(change(history), known)).toEqual(change(history))
  })
})
