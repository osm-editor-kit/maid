/**
 * The three-way merge of one change of a file: the file's state ("ours"), the server's current state ("theirs") and the
 * version the file was made from ("base"). Tags, positions, way nodes and relation members go through the merge core
 * shared with the save (packages/merge, docs/research/save-conflicts.md); what is the file's own stays here:
 *
 * - A new element, or one the server has no state for, applies as it is.
 * - Deleted on the server: nothing to do, for a delete and for a modify (Tobias, 2026-10-23). The save asks instead.
 * - A delete: changed on the server since, or still used → a decision, "keep" chosen at first (Tobias, 2026-10-23).
 * - The file's words: choices are "file" and "current", conflicts name the file's value and the current one, and notes
 *   are this module's texts (`osmchange_note_*`).
 *
 * Pure: every decision comes in as `choices`, so the plan is recomputed from the same inputs after each choice.
 */
import {
  type Conflict as CoreConflict,
  mergeElement,
  metresBetween,
  type Note,
  sameElement,
} from '@osm-editor-kit/maid-merge'
import deepEqual from 'fast-deep-equal'
import type { Duplicate } from './match.ts'
import { keyOf, type FileChange, type Message, type OsmElement, type ServerState } from './types.ts'

export { CLOSE_METRES, metresBetween, sameElement } from '@osm-editor-kit/maid-merge'

export type Choice = 'file' | 'current'

export type Conflict =
  | {
      readonly id: string
      readonly kind: 'tag'
      readonly key: string
      readonly base?: string
      readonly file?: string
      readonly current?: string
    }
  | { readonly id: string; readonly kind: 'position'; readonly metres: number }
  | { readonly id: string; readonly kind: 'nodes' }
  | { readonly id: string; readonly kind: 'members' }
  | {
      readonly id: string
      readonly kind: 'delete'
      /** Changed on the server since the file's version */
      readonly changed: boolean
      /** The ways and relations that still use it and that the file does not change to let go of it */
      readonly usedBy: readonly string[]
      readonly default: Choice
    }
  | {
      readonly id: string
      readonly kind: 'duplicate'
      /** The existing elements nearby with the same main tag, added since the file's element was made */
      readonly candidates: readonly Duplicate[]
    }

/**
 * - `clean`: the server has the file's version; the change applies as it is.
 * - `auto`: the server changed it since, and the merge needed no decision (the notes say what was done).
 * - `decide`: at least one conflict.
 * - `skip`: nothing to apply (already deleted, deleted on the server, already on the server).
 */
export type Status = 'clean' | 'auto' | 'decide' | 'skip'

export type Merged = {
  readonly status: Status
  readonly conflicts: readonly Conflict[]
  readonly notes: readonly Message[]
  /**
   * What to write: the element with every decision applied, `'delete'`, or undefined for nothing. Undefined too while
   * a conflict has no choice.
   */
  readonly result: OsmElement | 'delete' | undefined
}

/** Whether a conflict has a choice: its own, or the one it starts with */
export function choiceOf(
  conflict: Conflict,
  choices: Readonly<Record<string, Choice>>,
): Choice | undefined {
  return choices[conflict.id] ?? (conflict.kind === 'delete' ? conflict.default : undefined)
}

/** The core's answers, from the file's: "file" is mine, "current" is theirs */
function coreChoices(choices: Readonly<Record<string, Choice>>) {
  return Object.fromEntries(
    Object.entries(choices).map(([id, choice]) => [id, choice === 'file' ? 'mine' : 'theirs']),
  ) as Record<string, 'mine' | 'theirs'>
}

/** A core question in the file's words */
function fileConflict(conflict: CoreConflict): Conflict {
  if (conflict.kind !== 'tag') return conflict as Conflict
  const { mine, theirs, ...rest } = conflict
  return {
    ...rest,
    ...(mine !== undefined ? { file: mine } : {}),
    ...(theirs !== undefined ? { current: theirs } : {}),
  }
}

const fileNote = (note: Note): Message => ({
  id: `osmchange_note_${note.code}`,
  ...(note.values ? { values: note.values } : {}),
})

/**
 * Merges one change of the file with what the server has. `usedBy` are the ways and relations that still use an
 * element the file deletes (see plan.ts); it is only read for a delete.
 */
export function mergeChange(
  change: FileChange,
  server: ServerState | undefined,
  choices: Readonly<Record<string, Choice>>,
  usedBy: readonly string[] = [],
): Merged {
  const ours = change.element
  const key = keyOf(ours.type, ours.id)
  if (change.action === 'create' || !server)
    return { status: 'clean', conflicts: [], notes: [], result: ours }
  const { current } = server
  if (current === 'deleted') {
    return {
      status: 'skip',
      conflicts: [],
      notes: [
        {
          id:
            change.action === 'delete'
              ? 'osmchange_note_already_deleted'
              : 'osmchange_note_deleted_on_server',
        },
      ],
      result: undefined,
    }
  }
  const sameVersion = ours.version !== undefined && ours.version === current.version
  // the version the file was made from: the server's own when nothing changed since, else what the history gave
  const base = sameVersion ? current : server.base
  const baseNote: Message[] =
    !sameVersion && !base
      ? [
          {
            id: ours.version === undefined ? 'osmchange_note_no_version' : 'osmchange_note_no_base',
            values: { version: ours.version ?? 0 },
          },
        ]
      : []

  if (change.action === 'delete') {
    const changed = !sameVersion
    if (!changed && usedBy.length === 0)
      return { status: 'clean', conflicts: [], notes: [], result: 'delete' }
    const conflict: Conflict = {
      id: `${key}:delete`,
      kind: 'delete',
      changed,
      usedBy,
      default: 'current',
    }
    const choice = choiceOf(conflict, choices)
    return {
      status: 'decide',
      conflicts: [conflict],
      notes: baseNote,
      result: choice === 'file' ? 'delete' : undefined,
    }
  }

  const merged = mergeElement(
    { key, ...(base ? { base } : {}), mine: ours, theirs: current },
    coreChoices(choices),
  )
  const conflicts = merged.conflicts.map(fileConflict)
  const notes = [...baseNote, ...merged.notes.map(fileNote)]
  // both sides exist here, so the core's result is an element or open
  const result = merged.result === 'deleted' ? undefined : merged.result
  if (conflicts.length > 0) return { status: 'decide', conflicts, notes, result }
  if (result && sameElement(result, current))
    return {
      status: 'skip',
      conflicts,
      notes: [...notes, { id: 'osmchange_note_already_applied' }],
      result: undefined,
    }
  return { status: sameVersion ? 'clean' : 'auto', conflicts, notes, result }
}

function samePosition(a: OsmElement, b: OsmElement) {
  return (
    Math.abs((a.lat ?? 0) - (b.lat ?? 0)) < 1e-7 && Math.abs((a.lon ?? 0) - (b.lon ?? 0)) < 1e-7
  )
}

function round(metres: number) {
  return Math.round(metres * 10) / 10
}

/** What the file changes on an element: the keys, how far a node moved, whether a way's nodes or a relation's members changed */
export type FileChangeSummary = {
  readonly tags: readonly string[]
  /** Metres a node moved; absent when it did not */
  readonly metres?: number
  readonly nodes: boolean
  readonly members: boolean
}

/**
 * What the file changed on an element it modifies, against the version it was made from (the server's when the history
 * has none): so that the review can say "only moved 2.1 m", which is what most untagged nodes of a file are.
 * Undefined for a new or deleted element, and when the server has no state to compare with.
 */
export function fileChangeOf(
  change: FileChange,
  server: ServerState | undefined,
): FileChangeSummary | undefined {
  if (change.action !== 'modify' || !server) return undefined
  const ours = change.element
  const reference =
    server.base ??
    (server.current !== 'deleted' && server.current.version === ours.version
      ? server.current
      : undefined)
  if (!reference) return undefined
  const tags = [...new Set([...Object.keys(ours.tags), ...Object.keys(reference.tags)])]
    .filter((key) => ours.tags[key] !== reference.tags[key])
    .sort()
  const moved = ours.type === 'node' && !samePosition(ours, reference)
  return {
    tags,
    ...(moved ? { metres: round(metresBetween(reference, ours)) } : {}),
    nodes: ours.type === 'way' && !deepEqual(ours.nodes ?? [], reference.nodes ?? []),
    members: ours.type === 'relation' && !deepEqual(ours.members ?? [], reference.members ?? []),
  }
}
