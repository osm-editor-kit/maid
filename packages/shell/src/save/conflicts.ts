/**
 * A save that meets a conflict: someone changed on the server what was edited here since it was loaded, and the OSM
 * API answers the upload with 409 "Version mismatch". Instead of ending with that message, the save reads the current
 * versions of everything it changed or deleted, merges each with the merge core (packages/merge: the version that was
 * loaded is the base, the edit here is mine, the server's is theirs), and asks the mapper only where both sides
 * changed the same part. The answers and everything that needed none are then written as one undo step, and the
 * upload goes again. docs/research/save-conflicts.md has the rules and how Mapache does it.
 *
 * Pure apart from the model's graph: the fetching is in save.ts.
 */
import {
  type Choice,
  type Conflict,
  type ElementMerge,
  isGone,
  keyOf,
  mergeElement,
  type MergeInput,
  type Note,
  type OsmElement,
  sameElement,
  type State,
} from '@osm-editor-kit/maid-merge'
import {
  type Action,
  type Context,
  type EditHistory,
  type Graph,
  type OsmEntity,
  OsmNode,
  OsmRelation,
  OsmWay,
} from '@osm-editor-kit/maid-model'
import { elementOf, type ChangeElement, type OsmChange } from './osm-change.ts'

type ElementType = 'node' | 'way' | 'relation'

/** Whether an upload failed because an element changed on the server since it was loaded (`osm-api` sets `cause`) */
export function isVersionConflict(error: unknown) {
  return error instanceof Error && error.cause === 409 && /version mismatch/i.test(error.message)
}

/** The changed and deleted elements that the server has (positive ids), by type: what the conflict check reads */
export function idsToCheck(change: OsmChange): Record<ElementType, number[]> {
  const ids: Record<ElementType, number[]> = { node: [], way: [], relation: [] }
  for (const element of [...change.modify, ...change.delete])
    if (element.id > 0) ids[element.type].push(element.id)
  return ids
}

/** As many ids in one multi fetch as iD asks for (its `loadMultiple`): the URL stays short */
const CHUNK = 150

/** The OSM API's multi fetch (`/nodes.json?nodes=1,2`), which also answers deleted elements, with `visible: false` */
export function multiFetchUrls(apiUrl: string, ids: Record<ElementType, readonly number[]>) {
  const urls: string[] = []
  for (const type of ['node', 'way', 'relation'] as const) {
    const list = ids[type]
    for (let i = 0; i < list.length; i += CHUNK)
      urls.push(`${apiUrl}/api/0.6/${type}s.json?${type}s=${list.slice(i, i + CHUNK).join(',')}`)
  }
  return urls
}

/** One element of the API's JSON answer */
export type ApiElement = {
  type: ElementType
  id: number
  version?: number
  visible?: boolean
  tags?: Record<string, string>
  lat?: number
  lon?: number
  nodes?: number[]
  members?: { type: ElementType; ref: number; role: string }[]
}

/** The server states of a multi fetch's elements, by the editor's id: an element, or deleted with its version */
export function serverStates(elements: readonly ApiElement[]): Map<string, State> {
  const states = new Map<string, State>()
  for (const element of elements) {
    const key = keyOf(element.type, element.id)
    if (element.visible === false) {
      states.set(key, { deleted: true, ...(element.version ? { version: element.version } : {}) })
      continue
    }
    const { visible: _, ...rest } = element
    states.set(key, { ...rest, tags: element.tags ?? {} } as OsmElement)
  }
  return states
}

/** An entity as the merge compares it; a node without a place (half loaded) has none */
function stateOf(entity: OsmEntity | undefined): OsmElement | undefined {
  return entity ? (elementOf(entity) as OsmElement | undefined) : undefined
}

/**
 * The merges to make: each element the server has at another version than the one that was loaded. The base is the
 * loaded version (the history's base graph), mine is the editor's state now (deleted when it is gone here).
 */
export function conflictInputs(history: EditHistory, known: ReadonlyMap<string, State>) {
  const inputs: MergeInput[] = []
  for (const [key, theirs] of known) {
    const loaded = history.base.graph.hasEntity(key)
    const base = stateOf(loaded)
    if (base && !isGone(theirs) && theirs.version === base.version) continue
    const current = history.staging.graph.hasEntity(key)
    const mine: State = stateOf(current) ?? { deleted: true }
    inputs.push({ key, ...(base ? { base } : {}), mine, theirs })
  }
  return inputs
}

/** A question to the mapper, with the element it is about */
export type Question = Conflict & { readonly element: string }

export type Resolution = {
  readonly merges: readonly { readonly key: string; readonly merge: ElementMerge }[]
  readonly questions: readonly Question[]
  /** What the merge did by itself, per element */
  readonly notes: readonly (Note & { readonly element: string })[]
  /** Every question has an answer: the result can be written */
  readonly complete: boolean
}

/** Merges every element with the answers given so far */
export function resolveConflicts(
  inputs: readonly MergeInput[],
  choices: Readonly<Record<string, Choice>>,
): Resolution {
  const merges = inputs.map((input) => ({ key: input.key, merge: mergeElement(input, choices) }))
  return {
    merges,
    questions: merges.flatMap(({ key, merge }) =>
      merge.conflicts.map((conflict) => ({ ...conflict, element: key })),
    ),
    notes: merges.flatMap(({ key, merge }) =>
      merge.notes.map((note) => ({ ...note, element: key })),
    ),
    complete: merges.every(({ merge }) => merge.result !== undefined),
  }
}

/** The nodes that merged ways use and the graph does not have: they are loaded before the result is written */
export function missingNodes(resolution: Resolution, graph: Graph) {
  const missing = new Set<number>()
  for (const { merge } of resolution.merges) {
    const result = merge.result
    if (result === undefined || result === 'deleted' || result.type !== 'way') continue
    for (const ref of result.nodes ?? []) if (!graph.hasEntity(`n${ref}`)) missing.add(ref)
  }
  return [...missing]
}

/** Takes an element out of the ways and relations that hold it (as Mapache's `detach`), then out of the graph */
function removeEverywhere(graph: Graph, entity: OsmEntity) {
  let next = graph
  if (entity instanceof OsmNode)
    for (const way of next.parentWays(entity)) next = next.replace(way.removeNode(entity.id))
  for (const relation of next.parentRelations(entity))
    next = next.replace(relation.removeMembersWithID(entity.id))
  return next.remove(entity)
}

/**
 * Writes every merged element into the graph: its tags and geometry, and the server's version, so that the next
 * upload is accepted. A result that is deleted takes the element out; one that the editor does not have any more
 * (deleted here, the server's kept) brings it back. Run as one action, it is one undo step.
 */
export function mergeAction(resolution: Resolution, context: Context): Action {
  return (start: Graph) => {
    let graph = start
    for (const { key, merge } of resolution.merges) {
      const result = merge.result
      if (result === undefined) continue
      const entity = graph.hasEntity(key)
      if (result === 'deleted') {
        if (entity) graph = removeEverywhere(graph, entity)
        continue
      }
      const props = {
        tags: { ...result.tags },
        ...(result.version !== undefined ? { version: result.version } : {}),
      }
      const id = (type: ElementType, ref: number) => keyOf(type, ref)
      let next: OsmEntity
      if (result.type === 'node') {
        const loc: [number, number] = [result.lon ?? 0, result.lat ?? 0]
        next =
          entity instanceof OsmNode
            ? entity.update({ ...props, loc })
            : new OsmNode(context, { id: key, ...props, loc })
      } else if (result.type === 'way') {
        const nodes = (result.nodes ?? []).map((ref) => id('node', ref))
        next =
          entity instanceof OsmWay
            ? entity.update({ ...props, nodes })
            : new OsmWay(context, { id: key, ...props, nodes })
      } else {
        const members = (result.members ?? []).map((member) => ({
          id: id(member.type, member.ref),
          type: member.type,
          role: member.role,
        }))
        next =
          entity instanceof OsmRelation
            ? entity.update({ ...props, members })
            : new OsmRelation(context, { id: key, ...props, members })
      }
      graph = graph.replace(next)
    }
    return graph
  }
}

/**
 * The upload as the server's states make it: a changed element that is now what the server has is left out (a
 * merge that came out as theirs), a deletion of what the server deleted already is left out, and a deletion of what
 * the server has at a newer version carries that version (the merge said the deletion stands).
 */
export function adjustForServer(change: OsmChange, known: ReadonlyMap<string, State>): OsmChange {
  const state = (element: ChangeElement) => known.get(keyOf(element.type, element.id))
  return {
    create: change.create,
    modify: change.modify.filter((element) => {
      const theirs = state(element)
      return !(
        theirs &&
        !isGone(theirs) &&
        theirs.version === element.version &&
        sameElement(element as OsmElement, theirs)
      )
    }),
    delete: change.delete.flatMap((element) => {
      const theirs = state(element)
      if (!theirs) return [element]
      if (isGone(theirs)) return []
      return [{ ...element, version: theirs.version ?? element.version }]
    }),
  }
}
