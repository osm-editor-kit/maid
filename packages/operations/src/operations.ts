// The edit operations of the edit menu, as plain data and functions on the data model.
// Ported from iD's modules/operations (ISC, © iD contributors). Applicability and the order of
// checks follow iD. The map adds the view: `too_large` uses the optional `viewExtent` of the
// context (see extent.ts); the app adds the presets for extract (`presetOf`). Left out: hidden
// or not downloaded data, the localizer, and iD's OSM connection.
import {
  OsmNode,
  OsmRelation,
  OsmWay,
  actionChangeTags,
  actionCircularize,
  actionDeleteMultiple,
  actionDisconnect,
  actionExtract,
  actionOrthogonalize,
  actionOrthogonalizeWays,
  actionReflect,
  actionReverse,
  actionSplit,
  actionStraightenNodes,
  actionStraightenWay,
} from '@osm-editor-kit/maid-model'
import { Graph } from '@osm-editor-kit/maid-model'
import type { Action, DisconnectAction, OsmEntity } from '@osm-editor-kit/maid-model'
import { continueOperation } from './continue.ts'
import { deleteSegmentOperation } from './delete-segment.ts'
import { isTooLargeToEdit } from './extent.ts'
import { lineToAreaOperation } from './line-to-area.ts'
import { mergeOperation } from './merge.ts'
import { m } from './messages.ts'
import { reasonOf, resolveSelection } from './selection.ts'
import type { Operation, OperationContext } from './types.ts'

export { mergeOperation } from './merge.ts'

/**
 * A sentence for a reason: a message, or one for a single feature and a second for several. Functions, so the text is
 * read when the reason is shown, in the page's language.
 */
type Sentence = (() => string) | readonly [single: () => string, several: () => string]

/**
 * The sentence for a reason code of an action, for a selection of `count` features. A code with no sentence reads
 * "This cannot be done here".
 */
function reasonSentence(reasons: Record<string, Sentence>, code: string, count: number) {
  const sentence = Object.hasOwn(reasons, code) ? reasons[code] : undefined
  if (sentence === undefined) return m.operations_cannot_be_done_here()
  if (typeof sentence === 'function') return sentence()
  return count > 1 ? sentence[1]() : sentence[0]()
}

/** A node that belongs to at least one way (iD's "vertex") */
function isVertex(entity: OsmEntity, graph: Graph) {
  return entity instanceof OsmNode && entity.geometry(graph) === 'vertex'
}

/** The ids without repeats, keeping the first occurrence */
function unique(ids: readonly string[]) {
  return [...new Set(ids)]
}

/** The reason that blocks every action, or undefined when at least one can run. Several different reasons: 'multiple_blockers'. */
function blockedByAll(actions: Action[], graph: Graph) {
  const reasons: string[] = []
  for (const action of actions) {
    const reason = reasonOf(action, graph)
    if (reason === undefined) return undefined
    reasons.push(reason)
  }
  if (new Set(reasons).size > 1) return 'multiple_blockers'
  return reasons[0]
}

/** Thrown when `run` is called for a selection the operation does not apply to */
// `never`: a function that only throws infers `void`, which would stop `??` narrowing.
function notApplicable(operationID: string): never {
  throw new Error(`The ${operationID} operation does not apply to this selection`)
}

// Reverse

function sameTags(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** The oneway keys of a way: `oneway`, `oneway:bicycle`, `cycleway:right:oneway`, … */
const ONEWAY_KEY = /(^|:)oneway(:|$)/

/**
 * iD's reverse, with one addition for a way whose main direction is `-1` (`oneway`, or when that gives no direction,
 * as `no` or none, `oneway:bicycle`):
 * there Reverse is used to get rid of the `-1`, so every riding direction stays on the ground: each oneway key's `-1`
 * becomes `yes` and `yes` becomes `-1`. Any other way keeps its oneway values as in iD, so all of its directions turn
 * together (Reverse of a `yes` way fixes a way drawn the wrong way round). Never a mix of the two. A deviation from iD
 * (Tobias, 2026-11-26, ADR 0015).
 */
export function reverseAction(id: string): Action {
  return (graph) => {
    const reversed = actionReverse(id)(graph)
    const entity = reversed.hasEntity(id)
    if (!(entity instanceof OsmWay)) return reversed
    // the first key that gives a direction: `oneway=no` gives none, so a shared path's `oneway:bicycle` decides
    const main = [entity.tags.oneway, entity.tags['oneway:bicycle']].find(
      (value) => value === 'yes' || value === '-1',
    )
    if (main !== '-1') return reversed
    const tags = { ...entity.tags }
    for (const key of Object.keys(tags)) {
      if (!ONEWAY_KEY.test(key)) continue
      if (tags[key] === '-1') tags[key] = 'yes'
      else if (tags[key] === 'yes') tags[key] = '-1'
    }
    return actionChangeTags(id, tags)(reversed)
  }
}

/** Lines (not areas) and nodes whose direction tags would change. iD offers nothing else. */
function reverseTargets(context: OperationContext) {
  const graph = context.graph
  return (resolveSelection(context) ?? []).filter((entity) => {
    if (entity instanceof OsmWay) return entity.geometry(graph) === 'line'
    if (entity instanceof OsmNode) return reasonOf(actionReverse(entity.id), graph) === undefined
    return false
  })
}

/**
 * Reverse: lines and directional nodes. iD's reverse operation has no disabled state: a node
 * without a direction is not offered in the first place, so `applies` is false for it.
 */
export const reverseOperation: Operation = {
  id: 'reverse',
  get label() {
    return m.operations_reverse_label()
  },
  shortcut: 'v',
  group: 'structure',
  applies: (context) => reverseTargets(context).length > 0,
  disabled: () => undefined,
  // the direction tags it turns (`:left` to `:right`, `forward` to `backward`, …), on the lines and on their nodes
  changes: (context) => {
    const before = context.graph
    // an action may change the graph it gets (the editor passes a head graph): run it on a copy
    let after = new Graph(before)
    for (const entity of reverseTargets(context)) after = reverseAction(entity.id)(after)
    // the targets and the nodes of the lines: what reverse can touch
    const ids = reverseTargets(context).flatMap((entity) =>
      entity instanceof OsmWay ? [...new Set(entity.nodes), entity.id] : [entity.id],
    )
    const features = ids.flatMap((id) => {
      const was = before.hasEntity(id)
      const now = after.hasEntity(id)
      if (!was || !now || sameTags(was.tags, now.tags)) return []
      return [{ id, label: id, before: was.tags, after: now.tags }]
    })
    return {
      title: m.operations_reverse_changes_title(),
      features,
      submit: m.operations_reverse_label(),
    }
  },
  run: (context) => {
    const targets = reverseTargets(context)
    const nodes = targets.filter((entity) => entity instanceof OsmNode).length
    const n = targets.length
    let annotation: string
    if (nodes === 0) {
      annotation = m.operations_reverse_annotation_line({ n })
    } else if (nodes === n) {
      annotation = m.operations_reverse_annotation_point({ n })
    } else {
      annotation = m.operations_reverse_annotation_feature({ n })
    }
    return { actions: targets.map((entity) => reverseAction(entity.id)), annotation }
  },
}

// Split

const SPLIT_REASONS: Record<string, Sentence> = {
  not_eligible: () => m.operations_split_not_eligible(),
}

/** iD: one or more vertices, and nothing selected besides vertices and ways */
function splitPlan(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  const graph = context.graph
  const vertexIDs = entities.filter((entity) => isVertex(entity, graph)).map((entity) => entity.id)
  const wayIDs = entities.filter((entity) => entity instanceof OsmWay).map((entity) => entity.id)
  if (vertexIDs.length === 0 || vertexIDs.length + wayIDs.length !== entities.length)
    return undefined
  const action = actionSplit(vertexIDs)
  if (wayIDs.length > 0) action.limitWays(wayIDs)
  return { action, vertexIDs, wayIDs }
}

function splitAnnotation(geometries: string[], n: number) {
  if (geometries.length === 1 && geometries[0] === 'area') {
    return m.operations_split_annotation_area({ n })
  }
  if (geometries.length === 1 && geometries[0] === 'line') {
    return m.operations_split_annotation_line({ n })
  }
  return m.operations_split_annotation_feature({ n })
}

/**
 * Split: divides every way that passes through the selected vertices (or only the selected ways).
 * Afterwards the vertices and the resulting ways are selected, as in iD.
 */
export const splitOperation: Operation = {
  id: 'split',
  get label() {
    return m.operations_split_label()
  },
  shortcut: 'x',
  group: 'structure',
  applies: (context) => splitPlan(context) !== undefined,
  disabled: (context) => {
    const plan = splitPlan(context)
    if (!plan) return undefined
    const reason = reasonOf(plan.action, context.graph)
    return reason === undefined
      ? undefined
      : reasonSentence(SPLIT_REASONS, reason, context.selected.length)
  },
  run: (context) => {
    const { action, vertexIDs } = splitPlan(context) ?? notApplicable('split')
    const affected = action.ways(context.graph)
    const geometries = unique(affected.map((way) => way.geometry(context.graph)))
    return {
      actions: [action],
      annotation: splitAnnotation(geometries, affected.length),
      // as iD: the vertices, the ways that were split and the ways the split created
      select: (after) =>
        unique([
          ...vertexIDs,
          ...affected.map((way) => way.id),
          ...action.getCreatedWayIDs(),
        ]).filter((id) => after.hasEntity(id) !== undefined),
    }
  },
}

// Merge: see merge.ts (iD's chain of join, merge, merge polygon and merge nodes)

// Straighten

const STRAIGHTEN_REASONS: Record<string, Sentence> = {
  too_bendy: [
    () => m.operations_straighten_too_bendy_single(),
    () => m.operations_straighten_too_bendy_multiple(),
  ],
  straight_enough: [
    () => m.operations_straighten_straight_enough_single(),
    () => m.operations_straighten_straight_enough_multiple(),
  ],
  too_large: [
    () => m.operations_straighten_too_large_single(),
    () => m.operations_straighten_too_large_multiple(),
  ],
}

/**
 * iD's rule for ways: none is closed, the selected ways form one chain (two free ends in total),
 * and the chain has more than two nodes. A selected node pair must lie on the chain.
 */
function straightenableWays(ways: OsmWay[], nodes: OsmNode[]) {
  if (ways.some((way) => way.isClosed())) return false
  const starts: string[] = []
  const ends: string[] = []
  for (const way of ways) {
    const first = way.first()
    const last = way.last()
    if (first === undefined || last === undefined) return false
    starts.push(first)
    ends.push(last)
  }
  const once = (ids: string[]) => ids.filter((id) => ids.indexOf(id) === ids.lastIndexOf(id))
  const startsOnce = once(starts)
  const endsOnce = once(ends)
  const freeEnds =
    startsOnce.filter((id) => !endsOnce.includes(id)).length +
    endsOnce.filter((id) => !startsOnce.includes(id)).length
  if (freeEnds !== 2) return false
  const wayNodes = unique(ways.flatMap((way) => way.nodes))
  if (wayNodes.length <= 2) return false
  return nodes.length !== 2 || nodes.every((node) => wayNodes.includes(node.id))
}

/** iD: three or more nodes (points), or ways with nothing or exactly two nodes selected (lines) */
function straightenPlan(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  const nodes = entities.filter((entity): entity is OsmNode => entity instanceof OsmNode)
  const ways = entities.filter((entity): entity is OsmWay => entity instanceof OsmWay)
  if (nodes.length + ways.length !== entities.length) return undefined
  if (ways.length === 0 && nodes.length > 2) {
    const ids = nodes.map((node) => node.id)
    return {
      action: actionStraightenNodes(ids),
      kind: 'point',
      count: nodes.length,
      extentIDs: ids,
    }
  }
  if (
    ways.length > 0 &&
    (nodes.length === 0 || nodes.length === 2) &&
    straightenableWays(ways, nodes)
  ) {
    return {
      action: actionStraightenWay([...context.selected]),
      kind: 'line',
      count: ways.length,
      // as iD: two nodes picked on the line are the extent that must be in view, else the ways
      extentIDs: nodes.length === 2 ? nodes.map((node) => node.id) : [...context.selected],
    }
  }
  return undefined
}

/** Straighten: removes the bends of lines, or puts groups of points in a row */
export const straightenOperation: Operation = {
  id: 'straighten',
  get label() {
    return m.operations_straighten_label()
  },
  shortcut: 's',
  group: 'shape',
  applies: (context) => straightenPlan(context) !== undefined,
  disabled: (context) => {
    const plan = straightenPlan(context)
    if (!plan) return undefined
    const reason = reasonOf(plan.action, context.graph)
    if (reason !== undefined) return reasonSentence(STRAIGHTEN_REASONS, reason, plan.count)
    return isTooLargeToEdit(context, plan.extentIDs)
      ? reasonSentence(STRAIGHTEN_REASONS, 'too_large', plan.count)
      : undefined
  },
  run: (context) => {
    const plan = straightenPlan(context) ?? notApplicable('straighten')
    const n = plan.count
    let annotation: string
    if (plan.kind === 'point') {
      annotation = m.operations_straighten_annotation_point({ n })
    } else {
      annotation = m.operations_straighten_annotation_line({ n })
    }
    return { actions: [plan.action], annotation }
  },
}

// Square

const SQUARE_REASONS: Record<string, Sentence> = {
  end_vertex: [
    () => m.operations_square_end_vertex_single(),
    () => m.operations_square_end_vertex_multiple(),
  ],
  square_enough: [
    () => m.operations_square_square_enough_single(),
    () => m.operations_square_square_enough_multiple(),
  ],
  not_squarish: [
    () => m.operations_square_not_squarish_single(),
    () => m.operations_square_not_squarish_multiple(),
  ],
  multiple_blockers: () => m.operations_square_multiple_blockers(),
  too_large: [
    () => m.operations_square_too_large_single(),
    () => m.operations_square_too_large_multiple(),
  ],
}

type SquareTarget = { corner: boolean; action: Action; count: number }

/**
 * iD: each selected entity is either a way with more than two nodes (its whole outline is squared)
 * or a vertex on exactly one way (that corner is squared). Corners and whole features are not mixed.
 * Maid, not iD: selected ways that share nodes (a row of buildings) are squared together, as one
 * shape (`actionOrthogonalizeWays`), so the walls between them end square and stay put.
 */
function squareTargets(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  const graph = context.graph
  const targets: SquareTarget[] = []
  const ways: OsmWay[] = []
  for (const entity of entities) {
    if (entity instanceof OsmWay && unique(entity.nodes).length > 2) {
      ways.push(entity)
    } else if (isVertex(entity, graph)) {
      const parents = graph.parentWays(entity)
      const parent = parents.length === 1 ? parents[0] : undefined
      if (!parent) return undefined
      targets.push({ corner: true, action: actionOrthogonalize(parent.id, entity.id), count: 1 })
    } else {
      return undefined
    }
  }
  for (const group of connectedWays(ways)) {
    targets.push({
      corner: false,
      action:
        group.length === 1
          ? actionOrthogonalize(group[0]!.id)
          : actionOrthogonalizeWays(group.map((way) => way.id)),
      count: group.length,
    })
  }
  if (new Set(targets.map((target) => target.corner)).size > 1) return undefined
  return targets
}

/** The ways in groups that share nodes, each group in selection order */
function connectedWays(ways: OsmWay[]): OsmWay[][] {
  const groups: { ways: OsmWay[]; nodes: Set<string> }[] = []
  for (const way of ways) {
    const touching = groups.filter((group) => way.nodes.some((id) => group.nodes.has(id)))
    const merged = { ways: [way], nodes: new Set(way.nodes) }
    for (const group of touching) {
      merged.ways.unshift(...group.ways)
      for (const id of group.nodes) merged.nodes.add(id)
      groups.splice(groups.indexOf(group), 1)
    }
    groups.push(merged)
  }
  const order = new Map(ways.map((way, i) => [way.id, i]))
  return groups.map((group) => group.ways.sort((a, b) => order.get(a.id)! - order.get(b.id)!))
}

/** Square: makes the corners of a closed way (or of a line) right angles, or one corner */
export const squareOperation: Operation = {
  id: 'square',
  get label() {
    return m.operations_square_label()
  },
  shortcut: 'q',
  group: 'shape',
  applies: (context) => squareTargets(context) !== undefined,
  disabled: (context) => {
    const targets = squareTargets(context)
    if (!targets) return undefined
    const code = blockedByAll(
      targets.map((target) => target.action),
      context.graph,
    )
    if (code !== undefined) return reasonSentence(SQUARE_REASONS, code, context.selected.length)
    return isTooLargeToEdit(context)
      ? reasonSentence(SQUARE_REASONS, 'too_large', context.selected.length)
      : undefined
  },
  run: (context) => {
    const targets = squareTargets(context) ?? notApplicable('square')
    // as iD: each action runs on the graph left by the ones before, and is left out when disabled there
    let graph = context.graph.snapshot()
    const actions: Action[] = []
    let n = 0
    for (const target of targets) {
      if (reasonOf(target.action, graph) !== undefined) continue
      actions.push(target.action)
      graph = target.action(graph)
      n += target.count
    }
    const corner = targets.some((target) => target.corner)
    let annotation: string
    if (corner) {
      annotation = m.operations_square_annotation_corner({ n })
    } else {
      annotation = m.operations_square_annotation_feature({ n })
    }
    return { actions, annotation }
  },
}

// Make round

const CIRCULARIZE_REASONS: Record<string, Sentence> = {
  not_closed: [
    () => m.operations_circularize_not_closed_single(),
    () => m.operations_circularize_not_closed_multiple(),
  ],
  already_circular: [
    () => m.operations_circularize_already_circular_single(),
    () => m.operations_circularize_already_circular_multiple(),
  ],
  multiple_blockers: () => m.operations_circularize_multiple_blockers(),
  too_large: [
    () => m.operations_circularize_too_large_single(),
    () => m.operations_circularize_too_large_multiple(),
  ],
}

/**
 * iD: every selected entity is a way with at least two nodes. Not ported: iD first joins
 * unclosed ways into loops; here an unclosed way is disabled ("not a loop") instead.
 */
function circularizeTargets(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  if (!entities.every((entity) => entity instanceof OsmWay && unique(entity.nodes).length > 1))
    return undefined
  return entities.map((entity) => actionCircularize(entity.id))
}

/** Make round: turns a closed way into a circle */
export const circularizeOperation: Operation = {
  id: 'circularize',
  get label() {
    return m.operations_circularize_label()
  },
  shortcut: 'o',
  group: 'shape',
  applies: (context) => circularizeTargets(context) !== undefined,
  disabled: (context) => {
    const actions = circularizeTargets(context)
    if (!actions) return undefined
    const code = blockedByAll(actions, context.graph)
    if (code !== undefined) return reasonSentence(CIRCULARIZE_REASONS, code, actions.length)
    // as iD: only when some feature can be made round is the view checked
    return isTooLargeToEdit(context)
      ? reasonSentence(CIRCULARIZE_REASONS, 'too_large', actions.length)
      : undefined
  },
  run: (context) => {
    const actions = circularizeTargets(context) ?? notApplicable('circularize')
    let graph = context.graph.snapshot()
    const enabled: Action[] = []
    for (const action of actions) {
      if (reasonOf(action, graph) !== undefined) continue
      enabled.push(action)
      graph = action(graph)
    }
    const n = enabled.length
    return {
      actions: enabled,
      annotation: m.operations_circularize_annotation({ n }),
    }
  },
}

// Disconnect

const DISCONNECT_REASONS: Record<string, Sentence> = {
  not_connected: () => m.operations_disconnect_not_connected(),
  relation: () => m.operations_disconnect_relation(),
  too_large: [
    () => m.operations_disconnect_too_large_single(),
    () => m.operations_disconnect_too_large_multiple(),
  ],
}

/**
 * iD: vertices (with or without ways): the selected ways, or all ways, are separated at each
 * vertex. Only ways: the ways are separated from each other where they share a node, otherwise
 * from everything they touch. Anything else in the selection: not offered.
 */
function disconnectPlan(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  const graph = context.graph
  const ways: OsmWay[] = []
  const vertexIDs: string[] = []
  for (const entity of entities) {
    if (entity instanceof OsmWay) {
      ways.push(entity)
    } else if (isVertex(entity, graph)) {
      vertexIDs.push(entity.id)
    } else {
      return undefined
    }
  }

  if (vertexIDs.length > 0) {
    // with ways selected too, each of them must pass through one of the selected vertices
    if (ways.some((way) => !vertexIDs.some((vertexID) => way.nodes.includes(vertexID))))
      return undefined
    const actions = vertexIDs.map((vertexID) => {
      const action = actionDisconnect(vertexID)
      if (ways.length > 0) {
        action.limitWays(ways.filter((way) => way.nodes.includes(vertexID)).map((way) => way.id))
      }
      return action
    })
    return { actions, fromEachOther: false, extentIDs: vertexIDs, count: vertexIDs.length }
  }

  const wayIDs = ways.map((way) => way.id)
  const shared: DisconnectAction[] = []
  const sharedIDs: string[] = []
  const unshared: DisconnectAction[] = []
  const unsharedIDs: string[] = []
  for (const nodeID of unique(ways.flatMap((way) => way.nodes))) {
    if (!graph.hasEntity(nodeID)) continue
    const action = actionDisconnect(nodeID).limitWays(wayIDs)
    if (reasonOf(action, graph) === 'not_connected') continue
    const count = ways.filter((way) => way.nodes.includes(nodeID)).length
    if (count > 1) {
      shared.push(action)
      sharedIDs.push(nodeID)
    } else {
      unshared.push(action)
      unsharedIDs.push(nodeID)
    }
  }
  // as iD: the extent is that of the nodes that are disconnected, shared ones first
  if (shared.length > 0)
    return { actions: shared, fromEachOther: true, extentIDs: sharedIDs, count: ways.length }
  if (unshared.length > 0)
    return { actions: unshared, fromEachOther: false, extentIDs: unsharedIDs, count: ways.length }
  return undefined
}

/** Disconnect: separates lines and areas that share a node */
export const disconnectOperation: Operation = {
  id: 'disconnect',
  get label() {
    return m.operations_disconnect_label()
  },
  shortcut: 'd',
  group: 'structure',
  applies: (context) => disconnectPlan(context) !== undefined,
  disabled: (context) => {
    const plan = disconnectPlan(context)
    if (!plan) return undefined
    for (const action of plan.actions) {
      const reason = reasonOf(action, context.graph)
      if (reason !== undefined)
        return reasonSentence(DISCONNECT_REASONS, reason, context.selected.length)
    }
    return isTooLargeToEdit(context, plan.extentIDs)
      ? reasonSentence(DISCONNECT_REASONS, 'too_large', plan.count)
      : undefined
  },
  run: (context) => {
    const plan = disconnectPlan(context) ?? notApplicable('disconnect')
    return {
      actions: plan.actions,
      annotation: plan.fromEachOther
        ? m.operations_disconnect_annotation_from_each_other()
        : m.operations_disconnect_annotation_features(),
    }
  },
}

// Extract

/**
 * The name of the preset that keeps a point from coming out of this feature, following iD's operationExtract: a
 * way's preset has to allow points. A building does not: its point would carry no tags, since actionExtract keeps the
 * building keys on the area. Undefined when a point can come out, for a vertex, and without presets in the context.
 */
function extractBlockingPreset(entity: OsmEntity, context: OperationContext) {
  if (entity instanceof OsmNode) return undefined
  const preset = context.presetOf?.(entity, context.graph)
  return preset && !preset.geometry.includes('point') ? preset.name : undefined
}

/**
 * What extract is offered for: vertices and areas with tags. An area whose preset is not a point keeps a greyed
 * Extract with the reason (iD hides it). Untagged features and lone points do not get the button, as in iD. Lines
 * are left out: iD extracts from a line whose preset may be a point, but actionExtract here places the point at the
 * pole of inaccessibility, which only areas have.
 */
function extractOffered(entity: OsmEntity, context: OperationContext) {
  const graph = context.graph
  if (!entity.hasInterestingTags()) return false
  if (entity instanceof OsmNode) return graph.parentWays(entity).length > 0
  if (!(entity instanceof OsmWay)) return false
  return entity.geometry(graph) === 'area'
}

function extractTargets(context: OperationContext) {
  const entities = resolveSelection(context)
  if (!entities) return undefined
  return entities.every((entity) => extractOffered(entity, context)) ? entities : undefined
}

const EXTRACT_REASONS: Record<string, Sentence> = {
  too_large: [
    () => m.operations_extract_too_large_single(),
    () => m.operations_extract_too_large_multiple(),
  ],
}

/** Why a point cannot come out of features whose preset is not a point: one feature names its preset */
function notAPointSentence(count: number, preset: string) {
  return count > 1
    ? m.operations_extract_not_a_point_multiple()
    : m.operations_extract_not_a_point_single({ preset })
}

/**
 * Extract: pulls a point out of a vertex or an area. The new point is selected. Disabled when a feature's
 * preset is not a point (iD hides the operation then; Maid greys it out with the reason) and, as iD, when the
 * feature is mostly outside the view: `too_large`.
 */
export const extractOperation: Operation = {
  id: 'extract',
  get label() {
    return m.operations_extract_label()
  },
  shortcut: 'e',
  group: 'structure',
  applies: (context) => extractTargets(context) !== undefined,
  disabled: (context) => {
    const targets = extractTargets(context)
    if (!targets) return undefined
    const n = context.selected.length
    for (const entity of targets) {
      const preset = extractBlockingPreset(entity, context)
      if (preset !== undefined) return notAPointSentence(n, preset)
    }
    return isTooLargeToEdit(context) ? reasonSentence(EXTRACT_REASONS, 'too_large', n) : undefined
  },
  run: (context) => {
    const targets = extractTargets(context) ?? notApplicable('extract')
    const actions = targets.map((entity) => actionExtract(entity.id))
    const n = actions.length
    return {
      actions,
      annotation: m.operations_extract_annotation({ n }),
      select: () =>
        actions.map((action) => action.getExtractedNodeID()).filter((id) => id !== undefined),
    }
  },
}

/** iD's wording for both flips (core.yaml, reflect.too_large) */
const REFLECT_REASONS: Record<string, Sentence> = {
  too_large: [
    () => m.operations_reflect_too_large_single(),
    () => m.operations_reflect_too_large_multiple(),
  ],
}

/** Mirrors the selection along its long or its short axis, as iD's T and Y do */
function reflectOperation(axis: 'long' | 'short') {
  // what can be mirrored: at least one way, or several nodes. A single node has no axis.
  const targets = (context: OperationContext) => {
    const entities = context.selected.map((id) => context.graph.hasEntity(id))
    if (entities.length === 0 || entities.some((entity) => entity === undefined)) return undefined
    const nodes = entities.filter((entity) => entity instanceof OsmNode).length
    return entities.length > nodes || nodes >= 3 ? context.selected : undefined
  }
  return {
    id: `reflect-${axis}`,
    get label() {
      return axis === 'long'
        ? m.operations_reflect_long_label()
        : m.operations_reflect_short_label()
    },
    shortcut: axis === 'long' ? 't' : 'y',
    group: 'shape',
    applies: (context) => targets(context) !== undefined,
    disabled: (context) => {
      const ids = targets(context)
      if (!ids) return undefined
      return isTooLargeToEdit(context, ids)
        ? reasonSentence(REFLECT_REASONS, 'too_large', ids.length)
        : undefined
    },
    run: (context) => {
      const ids = targets(context) ?? notApplicable(`reflect-${axis}`)
      const n = ids.length
      return {
        actions: [actionReflect([...ids]).useLongAxis(axis === 'long')],
        annotation: m.operations_reflect_annotation({ n }),
      }
    },
  } satisfies Operation
}

export const reflectLongOperation = reflectOperation('long')
export const reflectShortOperation = reflectOperation('short')

// Delete

/** iD's reasons for delete that the data can decide, with iD's wording (core.yaml, operations.delete) */
const DELETE_REASONS: Record<string, Sentence> = {
  part_of_relation: [
    () => m.operations_delete_part_of_relation_single(),
    () => m.operations_delete_part_of_relation_multiple(),
  ],
  incomplete_relation: [
    () => m.operations_delete_incomplete_relation_single(),
    () => m.operations_delete_incomplete_relation_multiple(),
  ],
  has_wikidata_tag: [
    () => m.operations_delete_has_wikidata_tag_single(),
    () => m.operations_delete_has_wikidata_tag_multiple(),
  ],
  too_large: [
    () => m.operations_delete_too_large_single(),
    () => m.operations_delete_too_large_multiple(),
  ],
}

/** iD's annotation of one deleted feature, by its geometry. Several features: "Deleted 3 features". */
const DELETE_ANNOTATIONS: Record<string, () => string> = {
  point: () => m.operations_delete_annotation_point(),
  vertex: () => m.operations_delete_annotation_vertex(),
  line: () => m.operations_delete_annotation_line(),
  area: () => m.operations_delete_annotation_area(),
  relation: () => m.operations_delete_annotation_relation(),
}

/** Equatorial and polar radius in metres, as in iD's geo module */
const EQUATORIAL_RADIUS = 6.378137e6
const POLAR_RADIUS = 6.3567523e6
const TAU = 2 * Math.PI

/**
 * The distance in metres between two nodes, computed as iD's geoSphericalDistance (equirectangular
 * at their mean latitude). Infinity when a node has no position: every comparison with it is then
 * false, which is how iD's NaN behaves.
 */
function metresBetween(fromID: string, toID: string, graph: Graph) {
  const from = graph.hasEntity(fromID)
  const to = graph.hasEntity(toID)
  if (!(from instanceof OsmNode) || !(to instanceof OsmNode) || !from.loc || !to.loc)
    return Infinity
  const [lonA, latA] = from.loc
  const [lonB, latB] = to.loc
  const meanLat = (latA + latB) / 2
  const x =
    Math.abs(meanLat) >= 90
      ? 0
      : (lonA - lonB) *
        ((TAU * EQUATORIAL_RADIUS) / 360) *
        Math.abs(Math.cos((meanLat * Math.PI) / 180))
  const y = (latA - latB) * ((TAU * POLAR_RADIUS) / 360)
  return Math.hypot(x, y)
}

/**
 * iD's rule for the node selected after a vertex is deleted: the neighbour on the first way the
 * vertex belongs to. At an end of the way, the node next to it. In the middle, the nearer one (the
 * following one when both are equally near). Undefined for a way of one node.
 */
function nextNodeOnWay(vertex: OsmNode, graph: Graph) {
  const parent = graph.parentWays(vertex)[0]
  if (!parent) return undefined
  const nodes = parent.nodes
  const i = nodes.indexOf(vertex.id)
  if (i < 0) return undefined
  if (i === 0) return nodes[1]
  if (i === nodes.length - 1) return nodes[i - 1]
  const previous = nodes[i - 1]
  const following = nodes[i + 1]
  if (previous === undefined || following === undefined) return undefined
  const before = metresBetween(vertex.id, previous, graph)
  const after = metresBetween(vertex.id, following, graph)
  return before < after ? previous : following
}

/**
 * iD's protectedMember: a way that is a member of a route or a boundary, or the outer ring of a
 * multipolygon (a member without a role counts as outer). Deleting it would break that relation.
 */
function isProtectedWay(way: OsmWay, graph: Graph) {
  return graph.parentRelations(way).some((relation) => {
    const role = relation.memberById(way.id)?.role || 'outer'
    const type = relation.tags.type
    return type === 'route' || type === 'boundary' || (type === 'multipolygon' && role === 'outer')
  })
}

/**
 * iD's disabled reasons for delete, in iD's order, after `too_large` (the operation checks the
 * view first). Not here: `not_downloaded` (needs the tiles loaded) and `connected_to_hidden`
 * (needs the filters).
 */
/**
 * Why features cannot be deleted, as iD refuses it: a way that is part of a protected relation, an incomplete
 * relation, a Wikidata tag. Undefined when they can be. The view check (too large to edit) is the caller's.
 */
export function deleteReason(
  entities: OsmEntity[],
  graph: Graph,
): 'part_of_relation' | 'incomplete_relation' | 'has_wikidata_tag' | undefined {
  if (entities.some((entity) => entity instanceof OsmWay && isProtectedWay(entity, graph)))
    return 'part_of_relation'
  if (entities.some((entity) => entity instanceof OsmRelation && !entity.isComplete(graph)))
    return 'incomplete_relation'
  if (entities.some((entity) => (entity.tags.wikidata ?? '').trim().length > 0))
    return 'has_wikidata_tag'
  return undefined
}

/**
 * Delete: removes the selected features as one undo step. After one vertex is deleted, its
 * neighbour on the way is selected, as in iD; otherwise nothing is selected afterwards.
 * Maid's shortcut type takes one letter, and iD's key is Cmd/Ctrl+Backspace, so it has none here.
 */
export const deleteOperation: Operation = {
  id: 'delete',
  get label() {
    return m.operations_delete_label()
  },
  group: 'remove',
  applies: (context) => resolveSelection(context) !== undefined,
  disabled: (context) => {
    const entities = resolveSelection(context)
    if (!entities) return undefined
    // as iD: the view is checked before anything about the data
    if (isTooLargeToEdit(context))
      return reasonSentence(DELETE_REASONS, 'too_large', entities.length)
    const reason = deleteReason(entities, context.graph)
    return reason === undefined
      ? undefined
      : reasonSentence(DELETE_REASONS, reason, entities.length)
  },
  run: (context) => {
    const entities = resolveSelection(context) ?? notApplicable('delete')
    const graph = context.graph
    const only = entities.length === 1 ? entities[0] : undefined
    const annotation = only
      ? (DELETE_ANNOTATIONS[only.geometry(graph)]?.() ?? m.operations_delete_annotation_feature())
      : m.operations_delete_annotation_features({ n: entities.length })
    // computed on the graph before the delete, as iD does; select() checks it still exists after
    const next =
      only instanceof OsmNode && isVertex(only, graph) ? nextNodeOnWay(only, graph) : undefined
    return {
      actions: [actionDeleteMultiple(entities.map((entity) => entity.id))],
      annotation,
      select: (after) => (next !== undefined && after.hasEntity(next) !== undefined ? [next] : []),
    }
  },
}

/** The operations in the order of iD's edit menu */
export const defaultOperations: Operation[] = [
  continueOperation,
  reverseOperation,
  splitOperation,
  mergeOperation,
  straightenOperation,
  squareOperation,
  circularizeOperation,
  lineToAreaOperation,
  disconnectOperation,
  extractOperation,
  reflectLongOperation,
  reflectShortOperation,
  deleteSegmentOperation,
  deleteOperation,
]
