/**
 * The way's sign per direction, as the maxspeed field does it: one field for `traffic_sign`, and a button that splits
 * it into `traffic_sign:forward` (signed in the way's direction) and `traffic_sign:backward` (against it). Pure.
 */
import type { FieldTagEdit } from '@osm-editor-kit/maid-ui'

export const SIGN_DIRECTIONS = ['forward', 'backward', 'both'] as const
export type SignDirection = (typeof SIGN_DIRECTIONS)[number]

/** The key of a direction's sign */
export function signKey(direction: SignDirection): string {
  return direction === 'both' ? 'traffic_sign' : `traffic_sign:${direction}`
}

/** The keys the way's field covers: its own and the two directions */
export const WAY_SIGN_KEYS = SIGN_DIRECTIONS.map(signKey)

type Tags = Readonly<Record<string, string | undefined>>

/** Whether the way has a sign of its own per direction */
export function isSplit(tags: Tags): boolean {
  return Boolean(tags[signKey('forward')] || tags[signKey('backward')])
}

/**
 * The edits that split the field or join it again.
 *
 * - Split: the sign for both directions becomes the sign in the way's direction (a sign usually stands for one
 *   direction; the person moves it to backward when it is the other one). Nothing to move: no edit, the field only
 *   shows the two directions.
 * - Join: the signs of both directions, forward first, become one value; a sign tagged in both directions is
 *   written once.
 */
export function splitEdits(tags: Tags, split: boolean): FieldTagEdit[] {
  const both = tags[signKey('both')]
  if (split) {
    if (!both) return []
    const forward = tags[signKey('forward')]
    return [
      { key: signKey('forward'), value: forward ? joinValues([forward, both]) : both },
      { key: signKey('both'), value: undefined },
    ]
  }
  if (!isSplit(tags)) return []
  const values = (['forward', 'both', 'backward'] as const)
    .map((direction) => tags[signKey(direction)])
    .filter((value): value is string => Boolean(value))
  if (values.length === 0) return []
  return [
    { key: signKey('both'), value: joinValues(values) },
    { key: signKey('forward'), value: undefined },
    { key: signKey('backward'), value: undefined },
  ]
}

/**
 * Whether the split field shows the way's one sign in each direction: both directions got the same sign, so the edit
 * folded them into `traffic_sign` (directionEdits). The field stays split while it is shown.
 */
export function isFolded(tags: Tags): boolean {
  return !isSplit(tags) && Boolean(tags[signKey('both')])
}

/** The sign the split field shows for a direction: its own, or the folded sign of the way */
export function directionValue(tags: Tags, direction: 'forward' | 'backward'): string | undefined {
  return isFolded(tags) ? tags[signKey('both')] : tags[signKey(direction)]
}

/**
 * The edits for a new sign in one direction of the split field. When both directions then have the same sign, the
 * direction keys are not needed: the sign becomes `traffic_sign` (with a sign for both directions that was there,
 * each part once), as a side's tags fold into the plain key when both sides are equal. Editing a folded field splits
 * it again.
 */
export function directionEdits(
  tags: Tags,
  direction: 'forward' | 'backward',
  value: string | undefined,
): FieldTagEdit[] {
  const folded = isFolded(tags)
  const next = (side: 'forward' | 'backward') =>
    side === direction ? value || undefined : directionValue(tags, side)
  const forward = next('forward')
  const backward = next('backward')
  if (forward && forward === backward) {
    const both = folded ? undefined : tags[signKey('both')]
    return changed(tags, [
      { key: signKey('both'), value: joinValues(both ? [both, forward] : [forward]) },
      { key: signKey('forward'), value: undefined },
      { key: signKey('backward'), value: undefined },
    ])
  }
  return changed(tags, [
    { key: signKey('forward'), value: forward },
    { key: signKey('backward'), value: backward },
    ...(folded ? [{ key: signKey('both'), value: undefined }] : []),
  ])
}

/**
 * Only the edits that change a key: in a multi-selection an edit goes to every feature, so a key that is not meant to
 * change must not be written, not even with the value it has here
 */
function changed(tags: Tags, edits: FieldTagEdit[]): FieldTagEdit[] {
  return edits.filter(({ key, value }) => (tags[key] || undefined) !== (value || undefined))
}

/** Values joined with `;`, each part once, in order */
function joinValues(values: readonly string[]): string {
  const parts: string[] = []
  for (const value of values) {
    for (const part of value.split(';').map((text) => text.trim())) {
      if (part && !parts.includes(part)) parts.push(part)
    }
  }
  return parts.join(';')
}
