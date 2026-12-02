/**
 * The data of an osmChange file and of its merge, as plain values: no entities, no graph. The file, the server's
 * current state and the base version are all compared in this shape (the OSM API's JSON).
 */

import type { OsmElement } from '@osm-editor-kit/maid-merge'

// the element shape is the merge core's, shared with the save
export {
  keyOf,
  type ElementType,
  type Member,
  type OsmElement,
  type Tags,
} from '@osm-editor-kit/maid-merge'

export type ChangeAction = 'create' | 'modify' | 'delete'

export type FileChange = {
  readonly action: ChangeAction
  readonly element: OsmElement
  /** `<delete if-unused="true">`: the deletion is skipped when the element is still used */
  readonly ifUnused: boolean
  /** When the file's app made or last changed the element (`timestamp`), when it says */
  readonly timestamp?: string
}

export type OsmChangeFile = {
  /** The `generator` attribute (Go Map!!, JOSM, iD, ...) */
  readonly generator?: string
  /** The tags of the file's `<changeset>` (osm-api's osmChange, iD's draft import): `comment`, `source`, ... */
  readonly changesetTags?: Readonly<Record<string, string>>
  readonly changes: readonly FileChange[]
}

/**
 * What the server has for an element the file modifies or deletes: its current state (or that it is deleted), and
 * the version the file was made from when that is older and could be read.
 */
export type ServerState = {
  readonly current: OsmElement | 'deleted'
  readonly base?: OsmElement
}

/** A text to show, as a message id with its values: the headless code makes no sentences (ARCHITECTURE.md, Texts) */
export type Message = {
  readonly id: string
  readonly values?: Readonly<Record<string, string | number>>
}
