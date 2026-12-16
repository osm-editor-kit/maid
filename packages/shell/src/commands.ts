import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { device, m } from '@osm-editor-kit/maid-i18n'
import { OPERATION_GROUPS, visibleOperations } from '@osm-editor-kit/maid-operations'
import type { Operation, OperationGroup, OperationHint } from '@osm-editor-kit/maid-operations'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import type { MenuDetails } from '@osm-editor-kit/maid-ui'
import type { ReactNode } from 'react'
import { pasteAt } from './clipboard'
import { commandIcon } from './command-icons'
import { askOnTouch, changesDetails } from './operation-changes'
import { modKey } from './platform'
import { useSelection } from './selection'
import { useEngine, useShell } from './shell-context'
import { tagClipboardActions, useCopiedTags } from './tag-clipboard-store'

/** One entry of the edit menu: in the sidebar, on a right click, and behind its key */
export type Command = {
  id: string
  label: string
  /** iD's icon for it, the same in the sidebar and in the menu */
  icon: ReactNode
  /** The key as it is shown, e.g. "M" or "⌘C" */
  shortcut?: string
  /** What it does, when that is not its label: shown in its tooltip (not when `reason` is set) */
  description?: string
  /** The modifier keys its mode reads and what they do, under the label in its tooltip (`Operation.hints`) */
  hints?: OperationHint[]
  /** Why it cannot run now; then it is shown greyed out */
  reason?: string
  /** Its group in the command bar: one joined segment per run of one group (see `CommandBar`) */
  group?: string
  run: () => void
  /** Shows on the map what the command would do, or takes that away again */
  preview?: (on: boolean) => void
  /** A table beside the edit menu while the pointer is on the row: what blocks it, or what it copies (`MenuItem.details`) */
  details?: () => MenuDetails | undefined
  /**
   * The targets to pick from (`Operation.choices`), each a command of its own: the edit menu shows them in a flyout
   * under this one, the command bar as buttons of their own
   */
  submenu?: Command[]
}

/** A table of tags in one column, for the box beside Copy tags and Paste tags; none for no tags */
export function tagDetails(
  title: string,
  tags: Readonly<Record<string, string>>,
): MenuDetails | undefined {
  const keys = Object.keys(tags).sort()
  if (keys.length === 0) return undefined
  return {
    title,
    columns: [{ label: m.shell_command_value() }],
    rows: keys.map((key) => ({ label: key, cells: [tags[key]] })),
  }
}

/** The group of an operation without one: `structure`, as its docs say */
const DEFAULT_GROUP: OperationGroup = 'structure'

/** A command's place among the groups: its index in `OPERATION_GROUPS` */
const GROUP_RANK = new Map<string, number>(OPERATION_GROUPS.map((group, rank) => [group, rank]))
const groupRank = (group: string | undefined) =>
  GROUP_RANK.get(group ?? DEFAULT_GROUP) ?? GROUP_RANK.get(DEFAULT_GROUP)!

/** Why the commands of a protected feature cannot run: a filter protects it, or it is on another level than the one edited */
const protectedText = (cause: 'filter' | 'level'): string =>
  cause === 'level' ? m.shell_command_other_level() : m.shell_command_filter_protected()

/**
 * True if a filter protects the entity: it may be looked at, not changed. The builder records
 * that when it builds the feature, but a selection is built after the menu has been drawn and
 * nothing draws the menu again, so the filters are asked from the tags. Which geometry a way has
 * is not asked: the filter that protects its tags protects it as an area or as a line. A vertex
 * follows its ways.
 */
function protectedBy(engine: MaidEngine, id: string): boolean {
  if (engine.isReadOnly(id)) return true
  const { filters } = engine
  const readOnly = (
    tags: Record<string, string>,
    geometries: Parameters<typeof filters.stateOf>[1][],
  ) => {
    const parents = engine.filterParents(id)
    return geometries.some((geometry) => filters.stateOf(tags, geometry, parents) === 'readonly')
  }
  if (id.startsWith('w')) {
    const tags = engine.data.way(id)?.tags
    return tags !== undefined && readOnly(tags, ['area', 'line'])
  }
  if (id.startsWith('n')) {
    const ways = engine.data.nodeWays.get(id) ?? []
    if (ways.length > 0) return ways.some((way) => protectedBy(engine, way))
    const tags = engine.data.node(id)?.tags
    return tags !== undefined && readOnly(tags, ['point'])
  }
  return false
}

/** The tags of a feature in the engine: a node, a way or a relation; none for an unknown id */
export function tagsOfFeature(engine: MaidEngine, id: string): Readonly<Record<string, string>> {
  return (engine.data.node(id) ?? engine.data.way(id) ?? engine.data.relation(id))?.tags ?? {}
}

/** "Paste" at a place on the map, if something was copied */
export function usePasteCommand(at: { lon: number; lat: number } | undefined) {
  const { engine } = useShell()
  const { select } = useSelection()
  const canPaste = useEngine((e) => e.canPaste)
  if (!canPaste || !at) return []
  return [
    {
      id: 'paste',
      label: m.paste_tags_submit(),
      icon: commandIcon('paste'),
      shortcut: modKey('V'),
      group: 'position',
      run: () => select(pasteAt(engine, at.lon, at.lat)),
    },
  ]
}

/** Operations the edit menu lists before Move when they apply: iD's Continue, the default action at the end of a line */
const LEADING_OPERATIONS = ['continue']

/**
 * The items of the edit menu at a place, in order. On open ground (`ground`) only Paste: the selection is not what the
 * menu is about there. On a feature there is no Paste: pasting another geometry through a feature's menu makes no sense
 * (Cmd+V still pastes where the pointer is). Otherwise: the features at the place, then the commands of the selection.
 */
export function editMenuItems<Here, Selected, Pasted>(
  place: { ground?: boolean },
  parts: {
    here: readonly Here[]
    selection: readonly Selected[]
    paste: readonly Pasted[]
  },
): (Here | Selected | Pasted)[] {
  return place.ground ? [...parts.paste] : [...parts.here, ...parts.selection]
}

/**
 * What can be done with the selection now. The operations that lead (Continue, when it applies)
 * come first, as iD's edit menu has them. Then move, rotate and copy (group `position`), then the
 * other operations that apply (`edit.operation`), sorted by their group in `OPERATION_GROUPS`
 * (`structure` when they have none), so delete (`remove`) is last. The sort is stable: the order
 * within a group stays as the operations give it. The same list serves the command bar and the
 * edit menu. Empty without a selection. A feature that a filter protects keeps its commands,
 * greyed out with the reason. `at`: where the edit menu was opened with the pointer, for the operations about a part
 * of a feature (delete segment); the command bar passes none.
 */
export function useEditCommands(at?: { lon: number; lat: number }) {
  const { editor, engine } = useShell()
  const operations = useExtensionPoint(editor, 'edit.operation')
  const { ids, select } = useSelection()
  const lon = at?.lon
  const lat = at?.lat
  // the copied tags are read here, not in the engine's read below: a hook cannot run inside it
  const copied = useCopiedTags()
  // the version makes this read again after every edit: what applies depends on the data
  return useEngine((e): Command[] => {
    if (ids.length === 0) return []
    // a level lock first: choosing the feature's level is the quicker way out
    const protectedReason = ids.some((id) => engine.isOffLevel(id))
      ? protectedText('level')
      : ids.some((id) => protectedBy(engine, id))
        ? protectedText('filter')
        : undefined
    const place: [number, number] | undefined =
      lon !== undefined && lat !== undefined ? [lon, lat] : undefined
    const context = e.operationContext(place)
    // one point with a direction: R turns that direction, as iD's tooltip says
    const turnsDirection = e.transform.directionOf(ids) !== undefined
    // what applies, less the operations a superseding one replaces here (the core Merge under the areas union)
    const applicable = visibleOperations(operations, context)
    // the targets an operation offers (two sidewalks on one side), each run and previewed with its choice
    const submenuOf = (operation: Operation): Command[] | undefined => {
      const choices = protectedReason ? [] : (operation.choices?.(context) ?? [])
      if (choices.length === 0) return undefined
      return choices.map((choice) => ({
        id: `${operation.id}:${choice.id}`,
        label: choice.label,
        icon: commandIcon(operation.id, operation.icon),
        group: operation.group ?? DEFAULT_GROUP,
        reason: operation.disabled({ ...context, choice: choice.id }),
        run: () => {
          engine.previewOperation(null)
          const next = engine.runOperation(operation, place, choice.id)
          if (next) select(next.length > 0 ? next : null)
        },
        preview: (on: boolean) => engine.previewOperation(on ? operation : null, place, choice.id),
      }))
    }
    const commandOf = (operation: Operation): Command => {
      const submenu = submenuOf(operation)
      return {
        submenu,
        id: operation.id,
        label: operation.labelFor?.(context) ?? operation.label,
        icon: commandIcon(operation.id, operation.icon),
        // delete has a key with a modifier, which an operation's one-letter shortcut cannot say
        shortcut: operation.id === 'delete' ? modKey('⌫') : operation.shortcut?.toUpperCase(),
        group: operation.group ?? DEFAULT_GROUP,
        hints: operation.hints?.(),
        // with targets to pick from it can be opened while one of them can run (the others may be refused)
        reason:
          protectedReason ??
          (submenu
            ? submenu.every((choice) => choice.reason !== undefined)
              ? submenu[0]!.reason
              : undefined
            : operation.disabled(context)),
        run: () => {
          engine.previewOperation(null)
          // a touch device has no hover for the tag changes: it asks with them first (operation-changes.ts)
          const next = engine.runOperation(askOnTouch(operation, device().input === 'touch'), place)
          if (next) select(next.length > 0 ? next : null)
        },
        preview: (on: boolean) => engine.previewOperation(on ? operation : null, place),
        // asked on hover, with the data of that moment: what blocks it, or else the tags it changes
        details:
          operation.details || operation.changes
            ? () => {
                const at = engine.operationContext(place)
                return operation.details?.(at) ?? changesDetails(operation.changes?.(at))
              }
            : undefined,
      }
    }
    const leading = applicable
      .filter((operation) => LEADING_OPERATIONS.includes(operation.id))
      .map(commandOf)
    const rest: Command[] = [
      {
        id: 'move',
        label: m.shell_command_move(),
        icon: commandIcon('move'),
        shortcut: 'M',
        group: 'position',
        reason: protectedReason,
        run: () => void engine.setMode('move'),
      },
      {
        id: 'rotate',
        label: m.rotate_panel_title(),
        icon: commandIcon('rotate'),
        shortcut: 'R',
        group: 'position',
        description: turnsDirection ? m.rotate_point_description() : undefined,
        reason: protectedReason,
        run: () => void engine.setMode('rotate'),
      },
      {
        id: 'copy',
        label: m.shell_command_copy(),
        icon: commandIcon('copy'),
        shortcut: modKey('C'),
        group: 'position',
        reason: protectedReason,
        run: () => void engine.copy(),
      },
      // the tags of one feature, as key=value lines on the system clipboard; the paste dialog applies them
      {
        id: 'copy-tags',
        label: m.shell_command_copy_tags(),
        icon: commandIcon('copy-tags'),
        group: 'position',
        reason:
          ids.length !== 1
            ? m.shell_command_copy_tags_select_one()
            : Object.keys(tagsOfFeature(e, ids[0]!)).length === 0
              ? m.shell_command_copy_tags_none()
              : undefined,
        run: () => tagClipboardActions.copy(tagsOfFeature(engine, ids[0]!)),
        details:
          ids.length === 1
            ? () => tagDetails(m.shell_command_copies_these(), tagsOfFeature(engine, ids[0]!))
            : undefined,
      },
      ...(copied
        ? [
            {
              id: 'paste-tags',
              label: m.paste_tags_title(),
              icon: commandIcon('paste-tags'),
              group: 'position',
              reason: protectedReason,
              run: () => tagClipboardActions.openPaste(ids),
              details: () => tagDetails(m.shell_command_copied_tags(), copied),
            },
          ]
        : []),
      ...applicable
        .filter((operation) => !LEADING_OPERATIONS.includes(operation.id))
        .map(commandOf),
    ]
    // stable: the position commands stay first, and each group keeps the order its operations give
    return [...leading, ...rest.sort((a, b) => groupRank(a.group) - groupRank(b.group))]
  })
}
