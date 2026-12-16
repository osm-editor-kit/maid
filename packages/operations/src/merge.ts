// Merge (C), as iD's modules/operations/merge.js: the first of four actions that is not disabled, in iD's order:
// join (lines), merge (points into one line or area), merge polygon (closed areas into a multipolygon) and merge
// nodes (points). Ported from iD (ISC, © iD contributors). The actions are the model's; this file picks one, says why
// it cannot run, and names what is selected afterwards. Overlapping and touching areas are not refused, as in iD.
import {
  OsmNode,
  OsmRelation,
  OsmWay,
  actionJoin,
  actionMerge,
  actionMergeNodes,
  actionMergePolygon,
} from '@osm-editor-kit/maid-model'
import type { Action, Graph, OsmEntity } from '@osm-editor-kit/maid-model'
import { mergeDetails } from './merge-details.ts'
import { m } from './messages.ts'
import { reasonOf, resolveSelection } from './selection.ts'
import type { Operation, OperationContext } from './types.ts'

/**
 * iD's sentences for operations.merge (data/core.yaml), each read when it is asked for. A reason with no sentence here
 * reads "This cannot be done here".
 */
const MERGE_REASONS: Record<string, () => string> = {
  not_eligible: () => m.operations_merge_not_eligible(),
  not_adjacent: () => m.operations_merge_not_adjacent(),
  paths_intersect: () => m.operations_merge_paths_intersect(),
  conflicting_tags: () => m.operations_merge_conflicting_tags(),
  conflicting_relations: () => m.operations_merge_conflicting_relations(),
  incomplete_relation: () => m.operations_merge_incomplete_relation(),
  relation: () => m.operations_merge_relation(),
  // iD names the preset of the relation ("Turn Restriction", id-tagging-schema's name for type=restriction)
  restriction: () => m.operations_merge_restriction(),
}

/** The sentence for a reason code */
function sentenceOf(reason: string): string {
  return Object.hasOwn(MERGE_REASONS, reason)
    ? MERGE_REASONS[reason]!()
    : m.operations_cannot_be_done_here()
}

/** One of the four actions, with the kind it is and the ids it works on (in the order selected) */
type Candidate = {
  kind: 'join' | 'merge' | 'polygon' | 'nodes'
  action: Action
  ids: string[]
}

/** The actions that the selection has the shape for, in iD's order. A shape check, not the action's own reasons. */
function candidatesOf(entities: OsmEntity[], graph: Graph): Candidate[] {
  const ids = entities.map((entity) => entity.id)
  const ways = entities.filter((entity): entity is OsmWay => entity instanceof OsmWay)
  const nodes = entities.filter((entity): entity is OsmNode => entity instanceof OsmNode)
  const relations = entities.filter(
    (entity): entity is OsmRelation => entity instanceof OsmRelation,
  )
  const candidates: Candidate[] = []

  // join: two or more lines (a closed way without area tags is a line too)
  if (ways.length === entities.length && ways.every((way) => way.geometry(graph) === 'line')) {
    candidates.push({ kind: 'join', action: actionJoin(ids), ids })
  }

  // merge: points into the one way that is an area or a line
  const points = nodes.filter((node) => node.geometry(graph) === 'point')
  if (
    relations.length === 0 &&
    ways.length === 1 &&
    points.length >= 1 &&
    points.length === nodes.length &&
    points.length + 1 === entities.length
  ) {
    candidates.push({ kind: 'merge', action: actionMerge(ids), ids })
  }

  // merge polygon: closed ways and multipolygon relations
  if (
    entities.length >= 2 &&
    entities.every(
      (entity) =>
        (entity instanceof OsmWay && entity.isClosed()) ||
        (entity instanceof OsmRelation && entity.isMultipolygon()),
    )
  ) {
    candidates.push({ kind: 'polygon', action: actionMergePolygon(ids), ids })
  }

  // merge nodes: two or more points
  if (entities.length >= 2 && nodes.length === entities.length) {
    candidates.push({ kind: 'nodes', action: actionMergeNodes(ids), ids })
  }

  return candidates
}

/**
 * The action Merge runs for this selection, as iD's `getAction`: the first candidate that is not disabled; else the
 * first whose reason is not `not_eligible` (that reason is the one to show); else the first candidate.
 */
function mergePlan(context: OperationContext): Candidate | undefined {
  const entities = resolveSelection(context)
  if (!entities || entities.length < 2) return undefined
  const candidates = candidatesOf(entities, context.graph)
  if (candidates.length === 0) return undefined
  const graph = context.graph
  const enabled = candidates.find((candidate) => reasonOf(candidate.action, graph) === undefined)
  if (enabled) return enabled
  const interesting = candidates.find(
    (candidate) => reasonOf(candidate.action, graph) !== 'not_eligible',
  )
  return interesting ?? candidates[0]
}

/** Merge: joins lines, merges points into a line or an area, makes a multipolygon of areas, or merges points. */
export const mergeOperation: Operation = {
  id: 'merge',
  get label() {
    return m.operations_merge_label()
  },
  // the one merge whose result is not what was selected: areas become members of a new relation
  labelFor: (context) => {
    const plan = mergePlan(context)
    const creates =
      plan?.kind === 'polygon' &&
      !plan.ids.some((id) => context.graph.hasEntity(id)?.type === 'relation') &&
      reasonOf(plan.action, context.graph) === undefined
    return creates ? m.operations_merge_label_creates_relation() : m.operations_merge_label()
  },
  shortcut: 'c',
  group: 'structure',
  applies: (context) => mergePlan(context) !== undefined,
  disabled: (context) => {
    const plan = mergePlan(context)
    if (!plan) return undefined
    const reason = reasonOf(plan.action, context.graph)
    if (reason === undefined) return undefined
    return sentenceOf(reason)
  },
  // the tags or relations that block it, side by side
  details: (context) => {
    const plan = mergePlan(context)
    if (!plan) return undefined
    const reason = reasonOf(plan.action, context.graph)
    if (reason === undefined) return undefined
    return mergeDetails(context, plan, reason, sentenceOf(reason))
  },
  run: (context) => {
    const plan = mergePlan(context)
    if (!plan) throw new Error('The merge operation does not apply to this selection')
    const { ids, kind } = plan
    return {
      actions: [plan.action],
      annotation:
        kind === 'join'
          ? m.operations_merge_annotation_lines({ n: ids.length })
          : m.operations_merge_annotation_features({ n: ids.length }),
      // as iD: the selected features that still exist; when several do, only those with tags of their own
      select: (after) => {
        const survivors = ids.filter((id) => after.hasEntity(id) !== undefined)
        const tagged = survivors.filter((id) => after.hasEntity(id)?.hasInterestingTags() === true)
        return tagged.length > 0 && survivors.length > 1 ? tagged : survivors
      },
    }
  },
}
