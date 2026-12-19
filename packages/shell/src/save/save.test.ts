import { describe, expect, it } from 'bun:test'
import type { Editor } from '@osm-editor-kit/maid-core'
import {
  actionAddEntity,
  actionMoveNode,
  EditHistory,
  ModelContext,
  OsmNode,
} from '@osm-editor-kit/maid-model'
import type { UploadResult } from 'osm-api'
import type { DataSource } from '../config.ts'
import type { UploadInfo } from '../hooks'
import {
  applyConflict,
  conflictResolution,
  pendingChange,
  SaveConflict,
  uploadEdits,
} from './save.ts'
import { unsureUpload } from './unsure-upload.ts'

type Upload = { tags: Record<string, string>; diff: ReturnType<typeof pendingChange> }
type Shelled = Parameters<typeof uploadEdits>[0]

/**
 * The editor and a fake OSM client. The base has one node (n1, version 3). The test then moves it and
 * adds a bench, which gets the id n-1 the way a session gives one. The client never leaves the test.
 */
function setUp(
  options: {
    source?: DataSource
    fail?: boolean
    selectBench?: boolean
    brand?: string
    version?: string
    mockUpload?: boolean
    /** What each upload throws, in turn, before the uploads that go through */
    errors?: unknown[]
    /** The elements the server answers a multi fetch with */
    server?: unknown[]
  } = {},
) {
  const context = new ModelContext()
  const history = new EditHistory(context)
  history.merge([new OsmNode(context, { id: 'n1', loc: [13, 52], version: 3, tags: {} })])
  history.perform(actionMoveNode('n1', [13.1, 52.05]))
  history.commit({ annotation: 'Moved a node', selectedIDs: ['n1'] })
  const bench = new OsmNode(context, { loc: [13.2, 52.2], tags: { amenity: 'bench' } })
  history.perform(actionAddEntity(bench))
  history.commit({ annotation: 'Added a point', selectedIDs: [bench.id] })

  // the hooks the upload runs, by name (hooks.ts)
  const hookRuns: string[] = []
  const hookArgs: unknown[][] = []
  const fetched: string[] = []
  const editor = {
    context,
    history,
    fetch: async (url: string) => {
      fetched.push(url)
      return Response.json({ version: '0.6', elements: options.server ?? [] })
    },
    registry: () => ({ list: () => [] }),
    hooks: {
      run: (name: string, ...args: unknown[]) => {
        hookRuns.push(name)
        hookArgs.push(args)
      },
      apply: (_: string, value: unknown) => value,
    },
  } as unknown as Editor
  const uploads: Upload[] = []
  const reloads: { selection: string[]; delayMs: number }[] = []
  const answer: UploadResult = {
    77: {
      diffResult: {
        node: {
          '-1': { newId: 555, newVersion: 1 },
          '1': { newId: 1, newVersion: 4 },
        },
      },
    },
  }
  const OSM = {
    uploadChangeset: async (tags: Record<string, string>, diff: Upload['diff']) => {
      uploads.push({ tags, diff })
      if (options.fail) throw new Error('The element was changed by someone else')
      const error = options.errors?.shift()
      if (error !== undefined) throw error
      return answer
    },
  }
  const engine = {
    merge: () => undefined,
    selection: options.selectBench ? [bench.id] : [],
    reloadAfterUpload: (selection: readonly string[], delayMs: number) =>
      reloads.push({ selection: [...selection], delayMs }),
  }
  const shell = {
    config: {
      source: options.source ?? 'dev',
      loginServer: 'dev',
      apiUrl: 'https://api.example',
      mockUpload: options.mockUpload ?? false,
    },
    editor,
    engine,
    auth: { api: async () => OSM, getState: () => ({ user: 'Mapper' }) },
    id: 'maid-parking',
    brand: { name: options.brand ?? 'Maid Parking' },
    version: options.version ?? '2026-12-19-a1b2c3d',
  } as unknown as Shelled
  return { editor, history, context, shell, uploads, reloads, hookRuns, hookArgs, fetched }
}

describe('uploadEdits', () => {
  it('uploads the edits, then forgets them and loads the map again once', async () => {
    const { editor, history, shell, uploads, reloads, hookRuns, hookArgs } = setUp({
      selectBench: true,
    })

    const done = await uploadEdits(shell, { comment: 'Moved and added' })
    // modules hear of it, once (the import review is cleared), with what the upload was (MapRoulette links to it)
    expect(hookRuns).toEqual(['changeset.uploaded'])
    const [ids, upload] = hookArgs[0] as [number[], UploadInfo]
    expect(ids).toEqual([77])
    expect(upload.comment).toBe('Moved and added')
    expect(upload.server).toBe('dev')
    expect(upload.user).toBe('Mapper')
    expect(upload.changesetUrl(77)).toEndWith('/changeset/77')

    expect(done.changesets).toEqual([77])
    expect(done.selection).toEqual(['n555'])
    expect(uploads).toHaveLength(1)
    expect(uploads[0]?.tags.comment).toBe('Moved and added')
    // the changeset names the editor and its build, the same for every app, and the app in theme (ADR 0024)
    expect(uploads[0]?.tags.created_by).toBe('Maid 2026-12-19-a1b2c3d')
    expect(uploads[0]?.tags.theme).toBe('maid-parking')
    expect(uploads[0]?.tags.locale).toBe('en')
    expect(uploads[0]?.diff.create.map((e) => e.id)).toEqual([-1])
    expect(uploads[0]?.diff.modify.map((e) => e.id)).toEqual([1])
    // nothing is left to save and nothing to undo, as after iD's flush
    expect(history.hasChanges()).toBe(false)
    expect(history.getUndoAnnotation()).toBeUndefined()
    expect(pendingChange(editor)).toEqual({ create: [], modify: [], delete: [] })
    expect(reloads).toEqual([{ selection: ['n555'], delayMs: 2500 }])
  })

  it('sends the next edit alone: the saved ones are not sent a second time', async () => {
    const { context, history, shell, uploads } = setUp()
    await uploadEdits(shell, { comment: 'First' })

    const next = new OsmNode(context, { loc: [13.3, 52.3], tags: { amenity: 'bin' } })
    history.perform(actionAddEntity(next))
    history.commit({ annotation: 'Added a bin', selectedIDs: [next.id] })
    await uploadEdits(shell, { comment: 'Second' })

    expect(uploads).toHaveLength(2)
    expect(uploads[1]?.diff.create.map((e) => e.id)).toEqual([-2])
    expect(uploads[1]?.diff.modify).toEqual([])
    expect(uploads[1]?.diff.delete).toEqual([])
  })

  it('sends nothing when the app has no version: created_by would be wrong', async () => {
    const { history, shell, uploads } = setUp({ version: '' })

    expect(uploadEdits(shell, { comment: 'No version' })).rejects.toThrow(
      'created_by needs an app name',
    )

    expect(uploads).toHaveLength(0)
    expect(history.hasChanges()).toBe(true)
  })

  it('keeps the edits and does not reload the map when the upload fails', async () => {
    const { history, shell, reloads } = setUp({ fail: true })

    expect(uploadEdits(shell, { comment: 'Refused' })).rejects.toThrow('changed by someone else')

    expect(history.hasChanges()).toBe(true)
    expect(reloads).toEqual([])
  })

  it('uploads nothing on the mock', async () => {
    const { history, shell, uploads, reloads } = setUp({ source: 'mock' })

    expect(uploadEdits(shell, { comment: 'Not here' })).rejects.toThrow('on a server')

    expect(uploads).toEqual([])
    expect(history.hasChanges()).toBe(true)
    expect(reloads).toEqual([])
  })

  it("uploads on the mock's upload trial", async () => {
    const { shell, uploads } = setUp({ source: 'mock', mockUpload: true })
    await uploadEdits(shell, { comment: 'Trial' })
    expect(uploads).toHaveLength(1)
  })

  it('marks the outcome unknown when no answer came, and clears it after an upload that went through', async () => {
    const { shell } = setUp({ errors: [new TypeError('Failed to fetch')] })
    expect(uploadEdits(shell, { comment: 'Lost' })).rejects.toThrow('Failed to fetch')
    await Bun.sleep(0)
    expect(unsureUpload.get()).toBe(true)
    await uploadEdits(shell, { comment: 'Again' })
    expect(unsureUpload.get()).toBe(false)
  })
})

describe('a save that meets a conflict', () => {
  const conflict = Object.assign(
    new Error('OSM API: Version mismatch: Provided 3, server had: 4 of Node 1'),
    { cause: 409 },
  )
  // someone tagged n1 since it was loaded; here it was moved
  const server = [
    { type: 'node', id: 1, version: 4, lat: 52, lon: 13, tags: { amenity: 'post_box' } },
  ]

  it('reads the current versions, merges, writes one undo step, and uploads with the server version', async () => {
    const { editor, history, shell, uploads, fetched } = setUp({ errors: [conflict], server })
    const failed = await uploadEdits(shell, { comment: 'Moved' }).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(SaveConflict)
    const { session } = failed as SaveConflict
    // one multi fetch for the changed node; the new bench is not on the server
    expect(fetched).toEqual(['https://api.example/api/0.6/nodes.json?nodes=1'])
    expect(history.hasChanges()).toBe(true)

    const resolution = conflictResolution(editor, session, {})
    expect(resolution.questions).toEqual([])
    expect(resolution.notes).toEqual([
      { element: 'n1', code: 'server_tags', values: { keys: 'amenity' } },
    ])
    const steps = history.index
    expect(applyConflict(editor, session, {})).toBe(true)
    expect(history.index).toBe(steps + 1)
    expect(history.getUndoAnnotation()).toBe("Merged with the server's changes")

    await uploadEdits(shell, { comment: 'Moved' }, session.known)
    expect(uploads[1]?.diff.modify).toEqual([
      { type: 'node', id: 1, version: 4, lat: 52.05, lon: 13.1, tags: { amenity: 'post_box' } },
    ])
  })

  it('writes nothing while a question has no answer', async () => {
    const { editor, history, shell } = setUp({
      errors: [conflict],
      // moved far away on the server too: a question about the position
      server: [{ type: 'node', id: 1, version: 4, lat: 51, lon: 12, tags: {} }],
    })
    const { session } = (await uploadEdits(shell, { comment: 'Moved' }).catch(
      (error: unknown) => error,
    )) as SaveConflict
    expect(conflictResolution(editor, session, {}).questions.map((q) => q.id)).toEqual([
      'n1:position',
    ])
    const steps = history.index
    expect(applyConflict(editor, session, {})).toBe(false)
    expect(history.index).toBe(steps)
    expect(applyConflict(editor, session, { 'n1:position': 'theirs' })).toBe(true)
  })
})
