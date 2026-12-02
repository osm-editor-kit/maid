/**
 * The three-way merge of one element: mine (the edit made here), theirs (the server's current state) and the base (the
 * version mine was made from). Shared by the save, when the server answers an upload with a conflict, and by the
 * osmChange module, when a file meets a newer server. The rules (docs/research/save-conflicts.md):
 *
 * - Each part on its own, as Mapache's conflict.rs: every tag key, a node's position, a way's nodes, a relation's
 *   members, and whether the element exists. A part changed on one side takes that side; changed on both to the same
 *   value is fine; changed on both differently is a question for the mapper. Without a base every difference is a
 *   question.
 * - A node moved on both sides less than CLOSE_METRES apart keeps mine, with a note (Tobias, 2026-10-23).
 * - A way's nodes changed on both sides are merged by diff3, as iD's actionMergeRemoteChanges; a question only where
 *   the changes overlap. A relation's members are one part: in a route the order carries meaning.
 * - Existence: deleted on one side and unchanged on the other takes the deletion; deleted on one side and edited on
 *   the other is a question (Mapache), never dropped quietly.
 *
 * Pure: every answer comes in as `choices`, so the result is computed again from the same inputs after each answer.
 */
import deepEqual from 'fast-deep-equal'
import { diff3Merge } from 'node-diff3'
import type { Member, OsmElement, Tags } from './types.ts'

/** Both sides moved a node: closer together than this, in metres, and mine is taken */
export const CLOSE_METRES = 3

/** Which side a question is answered with */
export type Choice = 'mine' | 'theirs'

/** An element that is deleted: on the server (with the version of the deletion, when known), or here */
export type Gone = { readonly deleted: true; readonly version?: number }

export type State = OsmElement | Gone

export function isGone(state: State): state is Gone {
  return 'deleted' in state
}

export type MergeInput = {
  /** The editor's id of the element (`n1`): the prefix of every question's id */
  readonly key: string
  /** The version mine was made from; absent when it is not known */
  readonly base?: OsmElement
  readonly mine: State
  readonly theirs: State
}

/** A part changed on both sides: a question for the mapper */
export type Conflict =
  | {
      readonly id: string
      readonly kind: 'tag'
      readonly key: string
      readonly base?: string
      readonly mine?: string
      readonly theirs?: string
    }
  | { readonly id: string; readonly kind: 'position'; readonly metres: number }
  | { readonly id: string; readonly kind: 'nodes' }
  | { readonly id: string; readonly kind: 'members' }
  | {
      readonly id: string
      readonly kind: 'existence'
      readonly mine: 'deleted' | 'edited'
      readonly theirs: 'deleted' | 'edited'
    }

/** What the merge did by itself, as a code with values: the caller makes the sentence (ARCHITECTURE.md, Texts) */
export type Note = {
  readonly code:
    | 'server_tags'
    | 'server_moved'
    | 'moved_close'
    | 'server_nodes'
    | 'nodes_merged'
    | 'server_members'
    | 'deleted_on_server'
    | 'already_deleted'
  readonly values?: Readonly<Record<string, string | number>>
}

export type ElementMerge = {
  readonly conflicts: readonly Conflict[]
  readonly notes: readonly Note[]
  /** The element with every answer applied, or `'deleted'`. Undefined while a question has no answer. */
  readonly result: OsmElement | 'deleted' | undefined
  /** The result is what the server has: nothing of mine is left to upload */
  readonly same: boolean
  /** The server's version, which the next upload of the result must carry */
  readonly version?: number
}

type Choices = Readonly<Record<string, Choice>>

const EARTH_RADIUS = 6_371_008.8

/** Metres between two positions (haversine) */
export function metresBetween(
  a: { lat?: number; lon?: number },
  b: { lat?: number; lon?: number },
) {
  const rad = Math.PI / 180
  const dLat = ((b.lat ?? 0) - (a.lat ?? 0)) * rad
  const dLon = ((b.lon ?? 0) - (a.lon ?? 0)) * rad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat ?? 0) * rad) * Math.cos((b.lat ?? 0) * rad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

function samePosition(a: OsmElement, b: OsmElement) {
  return (
    Math.abs((a.lat ?? 0) - (b.lat ?? 0)) < 1e-7 && Math.abs((a.lon ?? 0) - (b.lon ?? 0)) < 1e-7
  )
}

/** Equal in what an upload sends: tags and geometry, not the version */
export function sameElement(a: OsmElement, b: OsmElement) {
  return (
    deepEqual(a.tags, b.tags) &&
    (a.type !== 'node' || samePosition(a, b)) &&
    deepEqual(a.nodes ?? [], b.nodes ?? []) &&
    deepEqual(a.members ?? [], b.members ?? [])
  )
}

function round(metres: number) {
  return Math.round(metres * 10) / 10
}

/** The answers for every question at once ("all mine", "all theirs"); answers given before are kept */
export function chooseAll(
  conflicts: readonly Conflict[],
  side: Choice,
  before: Choices = {},
): Record<string, Choice> {
  return Object.fromEntries(conflicts.map((conflict) => [conflict.id, before[conflict.id] ?? side]))
}

type Part<T> = { value: T | undefined; conflicts: Conflict[]; notes: Note[] }

function answered<T>(conflict: Conflict, mine: T, theirs: T, choices: Choices): Part<T> {
  const choice = choices[conflict.id]
  return {
    value: choice === undefined ? undefined : choice === 'mine' ? mine : theirs,
    conflicts: [conflict],
    notes: [],
  }
}

/** A one-sided change is taken; changes on both sides go to `both` */
function oneSided<T>(
  base: T | undefined,
  mine: T,
  theirs: T,
  serverNote: Note,
  both: () => Part<T>,
): Part<T> {
  if (deepEqual(mine, theirs)) return { value: mine, conflicts: [], notes: [] }
  if (base !== undefined && deepEqual(mine, base))
    return { value: theirs, conflicts: [], notes: [serverNote] }
  if (base !== undefined && deepEqual(theirs, base))
    return { value: mine, conflicts: [], notes: [] }
  return both()
}

function mergeTags(
  key: string,
  base: Tags | undefined,
  mine: Tags,
  theirs: Tags,
  choices: Choices,
): Part<Tags> {
  const tags: Record<string, string> = {}
  const conflicts: Conflict[] = []
  const kept: string[] = []
  let open = false
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const m = mine[k]
    const t = theirs[k]
    let value: string | undefined
    if (m === t) value = m
    else if (base && m === base[k]) {
      value = t
      kept.push(k)
    } else if (base && t === base[k]) value = m
    else {
      const conflict: Conflict = {
        id: `${key}:tag:${k}`,
        kind: 'tag',
        key: k,
        ...(base?.[k] !== undefined ? { base: base[k] } : {}),
        ...(m !== undefined ? { mine: m } : {}),
        ...(t !== undefined ? { theirs: t } : {}),
      }
      conflicts.push(conflict)
      const choice = choices[conflict.id]
      if (choice === undefined) open = true
      value = choice === 'mine' ? m : t
    }
    if (value !== undefined) tags[k] = value
  }
  const notes: Note[] =
    kept.length > 0 ? [{ code: 'server_tags', values: { keys: kept.sort().join(', ') } }] : []
  return { value: open ? undefined : tags, conflicts, notes }
}

type Position = { lat?: number; lon?: number }

function mergePosition(
  key: string,
  base: OsmElement | undefined,
  mine: OsmElement,
  theirs: OsmElement,
  choices: Choices,
): Part<Position> {
  const position = (element: OsmElement) => ({ lat: element.lat, lon: element.lon })
  if (samePosition(mine, theirs)) return { value: position(mine), conflicts: [], notes: [] }
  if (base && samePosition(mine, base))
    return {
      value: position(theirs),
      conflicts: [],
      notes: [{ code: 'server_moved', values: { metres: round(metresBetween(base, theirs)) } }],
    }
  if (base && samePosition(theirs, base)) return { value: position(mine), conflicts: [], notes: [] }
  const metres = metresBetween(mine, theirs)
  if (metres < CLOSE_METRES)
    return {
      value: position(mine),
      conflicts: [],
      notes: [{ code: 'moved_close', values: { metres: round(metres) } }],
    }
  return answered(
    { id: `${key}:position`, kind: 'position', metres: round(metres) },
    position(mine),
    position(theirs),
    choices,
  )
}

function mergeNodes(
  key: string,
  base: readonly number[] | undefined,
  mine: readonly number[],
  theirs: readonly number[],
  choices: Choices,
): Part<readonly number[]> {
  return oneSided(base, mine, theirs, { code: 'server_nodes' }, () => {
    if (base) {
      const nodes: number[] = []
      let clean = true
      for (const hunk of diff3Merge([...mine], [...base], [...theirs], {
        excludeFalseConflicts: true,
      })) {
        if (hunk.ok) nodes.push(...hunk.ok)
        else if (hunk.conflict) {
          const { a, o, b } = hunk.conflict
          if (deepEqual(o, a)) nodes.push(...b)
          else if (deepEqual(o, b)) nodes.push(...a)
          else clean = false
        }
      }
      if (clean) return { value: nodes, conflicts: [], notes: [{ code: 'nodes_merged' }] }
    }
    return answered({ id: `${key}:nodes`, kind: 'nodes' }, mine, theirs, choices)
  })
}

function mergeMembers(
  key: string,
  base: readonly Member[] | undefined,
  mine: readonly Member[],
  theirs: readonly Member[],
  choices: Choices,
): Part<readonly Member[]> {
  return oneSided(base, mine, theirs, { code: 'server_members' }, () =>
    answered({ id: `${key}:members`, kind: 'members' }, mine, theirs, choices),
  )
}

/** Deleted on one side or both */
function mergeExistence(input: MergeInput, choices: Choices): ElementMerge {
  const { key, base, mine, theirs } = input
  const version = theirs.version
  const versioned = version !== undefined ? { version } : {}
  if (isGone(mine) && isGone(theirs))
    return {
      conflicts: [],
      notes: [{ code: 'already_deleted' }],
      result: 'deleted',
      same: true,
      ...versioned,
    }
  // a change counts against the base: editing what the other side deleted is a question, not dropped quietly
  const changed = (state: OsmElement) => !base || !sameElement(base, state)
  if (isGone(theirs)) {
    const kept = mine as OsmElement
    if (!changed(kept))
      return {
        conflicts: [],
        notes: [{ code: 'deleted_on_server' }],
        result: 'deleted',
        same: true,
        ...versioned,
      }
    const conflict: Conflict = {
      id: `${key}:existence`,
      kind: 'existence',
      mine: 'edited',
      theirs: 'deleted',
    }
    const choice = choices[conflict.id]
    return {
      conflicts: [conflict],
      notes: [],
      // keeping mine brings it back with the server's version: the API takes that as an undelete
      result:
        choice === undefined
          ? undefined
          : choice === 'mine'
            ? { ...kept, ...versioned }
            : 'deleted',
      same: choice === 'theirs',
      ...versioned,
    }
  }
  if (!changed(theirs))
    return { conflicts: [], notes: [], result: 'deleted', same: false, ...versioned }
  const conflict: Conflict = {
    id: `${key}:existence`,
    kind: 'existence',
    mine: 'deleted',
    theirs: 'edited',
  }
  const choice = choices[conflict.id]
  return {
    conflicts: [conflict],
    notes: [],
    result: choice === undefined ? undefined : choice === 'mine' ? 'deleted' : theirs,
    same: choice === 'theirs',
    ...versioned,
  }
}

/** Merges one element. `choices` answers the questions by their id; an unanswered question leaves the result open. */
export function mergeElement(input: MergeInput, choices: Choices = {}): ElementMerge {
  const { key, base, mine, theirs } = input
  if (isGone(mine) || isGone(theirs)) return mergeExistence(input, choices)
  const parts: Part<unknown>[] = []
  const tags = mergeTags(key, base?.tags, mine.tags, theirs.tags, choices)
  parts.push(tags)
  let geometry: Partial<OsmElement> = {}
  let open = tags.value === undefined
  if (mine.type === 'node') {
    const position = mergePosition(key, base, mine, theirs, choices)
    parts.push(position)
    if (position.value) geometry = position.value
    else open = true
  } else if (mine.type === 'way') {
    const nodes = mergeNodes(key, base?.nodes, mine.nodes ?? [], theirs.nodes ?? [], choices)
    parts.push(nodes)
    if (nodes.value) geometry = { nodes: nodes.value }
    else open = true
  } else {
    const members = mergeMembers(
      key,
      base?.members,
      mine.members ?? [],
      theirs.members ?? [],
      choices,
    )
    parts.push(members)
    if (members.value) geometry = { members: members.value }
    else open = true
  }
  const conflicts = parts.flatMap((part) => part.conflicts)
  const notes = parts.flatMap((part) => part.notes)
  const versioned = theirs.version !== undefined ? { version: theirs.version } : {}
  const result: OsmElement | undefined = open
    ? undefined
    : { ...theirs, tags: tags.value ?? theirs.tags, ...geometry, ...versioned }
  return {
    conflicts,
    notes,
    result,
    same: result !== undefined && sameElement(result, theirs),
    ...versioned,
  }
}
