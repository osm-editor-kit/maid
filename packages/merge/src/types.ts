/**
 * The elements a merge compares, as plain values: no entities, no graph. Mine, theirs and the base are all compared in
 * this shape (the OSM API's JSON), so the save and the osmChange module can both hand them in.
 */

export type ElementType = 'node' | 'way' | 'relation'

export type Tags = Readonly<Record<string, string>>

export type Member = { readonly type: ElementType; readonly ref: number; readonly role: string }

/** One element as the OSM API's JSON has it. A new element has a negative id. */
export type OsmElement = {
  readonly type: ElementType
  readonly id: number
  /** Absent for a new element, and in a file that does not give it */
  readonly version?: number
  readonly tags: Tags
  readonly lat?: number
  readonly lon?: number
  readonly nodes?: readonly number[]
  readonly members?: readonly Member[]
}

/** The editor's id of an element: `n123`, `w-1` */
export function keyOf(type: ElementType, id: number) {
  return `${type[0]}${id}`
}
