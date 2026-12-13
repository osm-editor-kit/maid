/**
 * The writes of the table: plans (plan.ts) turned into history actions, and applied as one undo step.
 * Pure, except `applyPlan`, which performs on the history it is given.
 *
 * A plan that a read-only feature refuses changes nothing: `applyPlan` returns the refusal and performs no action.
 */
import type { Editor } from '@osm-editor-kit/maid-core'
import { type Action, actionChangeTags, type Graph, OsmWay } from '@osm-editor-kit/maid-model'
import { type PlanChange, type PlanResult, type PlanTarget, planCellWrite } from './plan.ts'
import type { TableColumn } from './table.ts'

/** The longest value OSM takes; the cell refuses a longer one */
export const MAX_VALUE_LENGTH = 255

export function targetOf(column: TableColumn): PlanTarget {
  return { id: column.id, tags: column.tags, reversed: column.reversed, readOnly: column.readOnly }
}

/**
 * The stored keys of a column whose tags differ from the base data (the edits of this session). The keys of both
 * sides count, so a removed key is a change too.
 */
export function changedKeysOf(base: Graph, column: TableColumn): ReadonlySet<string> {
  const before = base.hasEntity(column.id)
  if (!before) return new Set()
  const keys = new Set([...Object.keys(before.tags), ...Object.keys(column.tags)])
  return new Set([...keys].filter((key) => (before.tags[key] ?? '') !== (column.tags[key] ?? '')))
}

/** The history actions of a plan's changes: each way gets its tags after the change, one action per way */
export function actionsOf(graph: Graph, changes: readonly PlanChange[]): Action[] {
  const actions: Action[] = []
  for (const change of changes) {
    const entity = graph.hasEntity(change.id)
    if (!(entity instanceof OsmWay)) continue
    const tags: Record<string, string> = { ...entity.tags }
    for (const key of change.remove) delete tags[key]
    Object.assign(tags, change.set)
    actions.push(actionChangeTags(change.id, tags))
  }
  return actions
}

export type ApplyResult =
  | { readonly ok: true; readonly changed: number }
  | { readonly ok: false; readonly ids: readonly string[] }

/**
 * Performs a plan as one undo step. A refused plan (a read-only feature) performs nothing and returns the ids that
 * refused it. A plan that changes nothing is not committed.
 */
export function applyPlan(
  history: Editor['history'],
  graph: Graph,
  plan: PlanResult,
  annotation: string,
  selectedIDs: readonly string[],
): ApplyResult {
  if (!plan.ok) return { ok: false, ids: plan.ids }
  const actions = actionsOf(graph, plan.changes)
  if (actions.length === 0) return { ok: true, changed: 0 }
  history.perform(...actions)
  history.commit({ annotation, selectedIDs: [...selectedIDs] })
  return { ok: true, changed: actions.length }
}

/** The plan of one cell: the value under the display key, written to the stored key (plan.ts) */
export function cellPlan(
  column: TableColumn,
  displayKey: string,
  value: string | undefined,
): PlanResult {
  return planCellWrite(targetOf(column), displayKey, value)
}
