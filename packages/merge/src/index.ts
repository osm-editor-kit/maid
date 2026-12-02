// The three-way merge of OSM elements, shared by the save (a conflict on upload) and module-osmchange (a file against
// a newer server). Pure: no React, no map, no network. See docs/research/save-conflicts.md.

export * from './types.ts'
export {
  chooseAll,
  CLOSE_METRES,
  isGone,
  mergeElement,
  metresBetween,
  sameElement,
  type Choice,
  type Conflict,
  type ElementMerge,
  type Gone,
  type MergeInput,
  type Note,
  type State,
} from './merge.ts'
