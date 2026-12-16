import type { Action, Graph, OsmEntity } from '@osm-editor-kit/maid-model'
import type { OperationHost } from './index.ts'

/**
 * A rectangle in lon/lat, in the form the data model's Extent uses: its south-west corner (`min`)
 * and north-east corner (`max`), each as [lon, lat]. An Extent of `maid-model` fits this type.
 */
export type Extent = { min: [number, number]; max: [number, number] }

/** What an operation looks at: the current data and the ids of the selected entities, in the order they were selected */
export type OperationContext = {
  graph: Graph
  selected: readonly string[]
  /**
   * The part of the world the map shows now. Optional: without it, the operations that refuse a
   * feature which is mostly outside the view (`too_large`) never refuse. The app passes the map's bounds.
   */
  viewExtent?: Extent
  /**
   * The same view as its footprint in lon/lat: a convex polygon of its corners, in either winding.
   * Set for a turned map, where the view is not a box; when set, it is the view for `too_large`
   * and `viewExtent` is not read by the rule.
   */
  viewPolygon?: [number, number][]
  /**
   * The preset a feature's tags match (iD's `presetManager.match`): its name and the geometries it may be drawn as.
   * Optional: without it (no presets, or not made yet) extract offers a point from every tagged area. The app passes
   * the editor's presets.
   */
  presetOf?: (entity: OsmEntity, graph: Graph) => OperationPreset | undefined
  /**
   * Where the edit menu was opened with the pointer (a right click or a long press), as [lon, lat]. Absent in the
   * command bar, for keys and for a menu opened by the menu key. An operation about a part of a feature (delete
   * segment) reads which part from it.
   */
  at?: [number, number]
  /**
   * Which of the operation's `choices` the mapper picked (its `id`), for an operation that offers several targets (the
   * sidewalk that gets the tags). Absent: the operation's own default.
   */
  choice?: string
  /**
   * The values the mapper picked in the operation's confirm dialog (`Operation.confirm`), one per key that has
   * several. Absent: the operation's own default (the survivor's value), as for the preview.
   */
  picks?: Readonly<Record<string, string>>
}

/**
 * What an operation asks the mapper before it runs (`Operation.confirm`): the tags of the feature that stays, before and
 * after, as a tag diff, and a value to pick for each key that has several. The editor shows it in a dialog; OK runs
 * the operation with `context.picks`, Cancel changes nothing.
 */
export type OperationConfirm = {
  title: string
  /** A sentence above the diff: what will happen */
  text?: string
  /** The keys with several values, each with its values (the default first) */
  picks: readonly { key: string; options: readonly string[] }[]
  /** The tags of the feature that stays, now and after the operation (with `context.picks`) */
  before: Readonly<Record<string, string>>
  after: Readonly<Record<string, string>>
  /** The label of the button that runs it */
  submit: string
}

/**
 * A line the map draws while a command is hovered (`Operation.preview`), as [lon, lat] positions. A bare line, or
 * `style: 'mark'`, is an existing part marked in blue (the segment delete segment takes out, the sidewalk that gets the
 * tags); `style: 'helper'` is a dotted blue helper line for something that is not there yet (where a sidewalk would be
 * extracted).
 */
export type OperationPreviewLine =
  | [number, number][]
  | { line: [number, number][]; style: 'mark' | 'helper' }

/** One of the targets an operation offers (`Operation.choices`): the edit menu lists them in a flyout */
export type OperationChoice = { id: string; label: string }

/** What an operation reads of a preset (see `OperationContext.presetOf`); a `Preset` of maid-presets fits this type */
export type OperationPreset = { name: string; geometry: readonly string[] }

/** What running an operation means: actions that become one undo step */
export type OperationResult = {
  actions: Action[]
  /** Name of the undo step, e.g. "Reversed a line" */
  annotation: string
  /**
   * What is selected afterwards, asked with the graph the actions left behind. A function,
   * because ids of entities that an action creates are only known once it really ran.
   * Absent: the selection stays.
   */
  select?: (after: Graph) => string[]
}

/** A modifier key of an operation and what it does, for its tooltip (see `Operation.hints`) */
export type OperationHint = { keys: string; text: string }

/**
 * A small table that explains an operation (`Operation.details`): one column per feature, one row per tag key or
 * relation. The edit menu shows it in a box beside the row while the pointer is on it.
 */
export type OperationDetails = {
  /** The heading: why the operation cannot run, or what it would do */
  title: string
  /**
   * The features, in the order selected: a short label, the feature's id, and a note on how the values were read
   * (Merge: "reversed" for a line the join turns around, whose direction tags are shown turned)
   */
  columns: readonly { label: string; id: string; note?: string }[]
  /** Rows that block the operation first (`conflict`), then the others; a cell without a value is undefined */
  rows: readonly { label: string; cells: readonly (string | undefined)[]; conflict?: boolean }[]
}

/**
 * The tags an operation changes, feature by feature (`Operation.changes`): the tags now and after it. One source for
 * both previews of the shell: beside the edit menu while the pointer is on the row (desktop), and as the confirm
 * dialog before it runs on a touch device, which has no hover (Tobias, 2026-11-26).
 */
export type OperationChanges = {
  /** The heading: what the operation does to the tags */
  title: string
  /** Only the features whose tags change; empty or undefined means no tag changes */
  features: readonly {
    id: string
    label: string
    before: Readonly<Record<string, string>>
    after: Readonly<Record<string, string>>
  }[]
  /** The label of the confirm dialog's button that runs it */
  submit: string
}

/** The groups of the command bar, in their order there (see `Operation.group`) */
export const OPERATION_GROUPS = ['position', 'shape', 'structure', 'remove'] as const
export type OperationGroup = (typeof OPERATION_GROUPS)[number]

/**
 * Something the editor can do to the selection, as iD's edit menu offers it. An operation is
 * plain data and functions on the graph: no map, no UI. The editor shows `label` and `shortcut`,
 * asks `applies` and `disabled`, and performs what `run` returns.
 */
export type Operation = {
  id: string
  label: string
  /** The label for this selection, when it can say more than `label`: that a merge creates a relation */
  labelFor?(context: OperationContext): string
  /**
   * Its icon in the edit menu and the command bar: a name in iD's sprites (`fas-th`, `temaki-…`). iD's own
   * operations need none (the shell knows their icons by id); a module's operation without one shows an empty square.
   */
  icon?: string
  /** iD's key for it, a single lower-case letter */
  shortcut?: string
  /**
   * The modifier keys the operation's mode reads, shown in its tooltip under the label: each a key or keys in the neutral
   * form of the shortcut labels (`Shift`, `Alt`, `Shift+Alt`) and what it does. Asked when the tooltip is made, so the
   * texts follow the page's language.
   */
  hints?(): OperationHint[]
  /**
   * Its group in the command bar, which keeps a group's buttons together and puts space between groups: `position`
   * (move, rotate, copy), `shape` (square, circularize, straighten, reflect), `structure` (split, merge, disconnect,
   * extract, cut, divide, …), `remove` (delete). Without one it goes into `structure`.
   */
  group?: OperationGroup
  /** Whether this operation makes sense for this selection at all. False: it is not offered. */
  applies(context: OperationContext): boolean
  /** Why it cannot run now although it applies, as a sentence for a tooltip. Undefined: it can run. */
  disabled(context: OperationContext): string | undefined
  /**
   * Lines, each as [lon, lat] positions, that the map marks while the command is hovered, in place of the outlines
   * `run` would give: for an operation whose result is easier to see as the part it is about (delete segment), or as
   * helper lines for what it adds (extract a sidewalk). Reads `context.choice` when the operation has `choices`.
   */
  preview?(context: OperationContext): OperationPreviewLine[]
  /**
   * The targets to pick from when there are several (two sidewalks on one side of the road): the edit menu shows them
   * in a flyout under the operation, and runs and previews it with `context.choice` set to the picked one's `id`.
   * Empty or absent: no choice, the operation runs as it is.
   */
  choices?(context: OperationContext): OperationChoice[]
  /**
   * What lies behind `disabled` (or what the operation would do), as a table of the selected features' tags or
   * relations, for the box beside the edit menu. Asked only while the pointer is on the operation's row. Undefined:
   * there is nothing more to show than the sentence.
   */
  details?(context: OperationContext): OperationDetails | undefined
  /**
   * The tags it would change, for a preview: the shell shows them beside the edit menu on hover, and on a touch device
   * asks with them before it runs. Undefined or no features: it changes no tags (or says nothing about them).
   */
  changes?(context: OperationContext): OperationChanges | undefined
  /**
   * Asks before it runs: when this returns something, the edit menu and the key open a dialog with it, and the
   * operation runs only on OK, with the picked values in `context.picks` (asked again with them, so the diff follows
   * the picks). Undefined: it runs at once, as without `confirm`. No silent change the mapper did not see: the merge of
   * areas with different tags asks here (Tobias, 2026-11-25).
   */
  confirm?(context: OperationContext): OperationConfirm | undefined
  /** Only called when `applies` is true and `disabled` is undefined */
  run(context: OperationContext): OperationResult
  /**
   * For an operation that needs more input than the selection (a rectangle's corners, a cut line). When set, the edit
   * menu and the key call this instead of `run`, and `run` is never called: no outline preview either, only the lines of `preview` when it has one (`run` stays required by
   * the type, so it returns no actions). The module starts its own mode here, and that mode makes the one undo step
   * (ADR 0011, hook 5). `host` is what runs it: the renderer declares its members (the engine and the editor).
   */
  start?(context: OperationContext, host: OperationHost): void
  /**
   * Ids of operations this one hides in the edit menu, and on their keys, while it applies to the selection (enabled or
   * not): the superseding one is the one shown and run. See `supersededIDs` in supersedes.ts.
   */
  supersedes?: readonly string[]
}
