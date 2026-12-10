/**
 * What is wrong or old in a way's maxspeed tags, and the tag changes that fix it. Pure.
 *
 * A finding with `changes` can be applied with one click ("Clean up"); one without is a hint for the person, because
 * the wiki asks for a look before such values change (docs/research/maxspeed-tagging-wiki.md, sections 1 and 8).
 * The fixes keep the meaning: a spelling, a key order, a speed split into two equal directions. None of them
 * guesses a speed.
 */
import { normalizeConditional, parseSpeedRules } from './conditional.ts'
import { readTimes } from './schedule.ts'
import { normalizeSpeed, speedKind } from './speed.ts'
import {
  conditionalKey,
  DIRECTIONS,
  normalizeType,
  REASON_DE_KEY,
  REASON_KEY,
  SOURCE_KEY,
  speedKey,
  TYPE_KEY,
  typeOf,
  type TagChanges,
  type Tags,
} from './tags.ts'

export type FindingId =
  | 'speedSpelling'
  | 'conditionalSpelling'
  | 'conditionalKeyOrder'
  | 'countryValueInMaxspeed'
  | 'typeSpelling'
  | 'reasonIsType'
  | 'reasonLanguageKey'
  | 'sameBothDirections'
  | 'sameConditionalBothDirections'
  | 'deprecatedKey'
  | 'deprecatedValue'
  | 'unreadableCondition'
  | 'conditionalWithoutSpeed'
  | 'ruleRepeatsSpeed'
  | 'unknownSpeed'

export type Finding = {
  id: FindingId
  /** The key the finding is about */
  key: string
  /** The value as it is now, and the value it gets, where that is one text */
  from?: string
  to?: string
  /** The changes that fix it; absent for a hint */
  changes?: TagChanges
}

/** The speed of a country value in Germany (TILDA's maxspeed_from_type.lua and the wiki, section 4) */
const COUNTRY_SPEEDS: Readonly<Record<string, { speed: string; type: string }>> = {
  'DE:urban': { speed: '50', type: 'DE:urban' },
  'DE:rural': { speed: '100', type: 'DE:rural' },
  'DE:motorway': { speed: 'none', type: 'DE:motorway' },
  'DE:zone30': { speed: '30', type: 'DE:zone30' },
  'DE:zone:30': { speed: '30', type: 'DE:zone30' },
  'DE:zone20': { speed: '20', type: 'DE:zone20' },
  'DE:zone:20': { speed: '20', type: 'DE:zone20' },
  'DE:zone10': { speed: '10', type: 'DE:zone10' },
  'DE:zone:10': { speed: '10', type: 'DE:zone10' },
  'DE:bicycle_road': { speed: '30', type: 'DE:bicycle_road' },
}

/** Values of `maxspeed:reason` that are the kind of limit */
const REASON_TYPES: Readonly<Record<string, string>> = {
  zone30: 'DE:zone30',
  zone20: 'DE:zone20',
  zone10: 'DE:zone10',
}

const DEPRECATED_KEYS: Readonly<Record<string, string>> = {
  'maxspeed:source': SOURCE_KEY,
}

export function findings(tags: Tags): Finding[] {
  const found: Finding[] = []

  // maxspeed:conditional:forward → maxspeed:forward:conditional (the wiki's order; TILDA reads only this one)
  for (const direction of ['forward', 'backward'] as const) {
    const wrong = `maxspeed:conditional:${direction}`
    const value = tags[wrong]
    if (value === undefined) continue
    const right = conditionalKey(direction)
    const existing = tags[right]
    const merged = existing ? `${existing}; ${value}` : value
    found.push({
      id: 'conditionalKeyOrder',
      key: wrong,
      to: right,
      changes: { [wrong]: undefined, [right]: normalizeConditional(merged) },
    })
  }

  for (const [old, current] of Object.entries(DEPRECATED_KEYS)) {
    const value = tags[old]
    if (value === undefined) continue
    found.push({
      id: 'deprecatedKey',
      key: old,
      to: current,
      changes: tags[current] === undefined ? { [old]: undefined, [current]: value } : undefined,
    })
  }

  for (const direction of DIRECTIONS) {
    const key = speedKey(direction)
    const value = tags[key]
    if (value === undefined) continue
    const country = COUNTRY_SPEEDS[value.trim()]
    if (country) {
      // the zone must not get lost: written to maxspeed:type when no kind of limit is tagged (a free-text source such
      // as `survey` is none). A direction has no key of its own for it, so its value is only reported.
      const typed = typeOf(tags).key !== undefined
      found.push({
        id: 'countryValueInMaxspeed',
        key,
        from: value,
        to: country.speed,
        changes:
          direction !== 'both'
            ? undefined
            : { [key]: country.speed, ...(typed ? {} : { [TYPE_KEY]: country.type }) },
      })
      continue
    }
    if (['signals', 'variable', 'default'].includes(value.trim())) {
      found.push({ id: 'deprecatedValue', key, from: value })
      continue
    }
    const cleaned = normalizeSpeed(value)
    if (cleaned !== value) {
      found.push({
        id: 'speedSpelling',
        key,
        from: value,
        to: cleaned,
        changes: { [key]: cleaned },
      })
    } else if (speedKind(value) === 'unknown') {
      found.push({ id: 'unknownSpeed', key, from: value })
    }
  }

  // maxspeed:type in its usual spelling; source:maxspeed is left as it is (also free text)
  const type = tags[TYPE_KEY]
  if (type !== undefined && normalizeType(type) !== type) {
    found.push({
      id: 'typeSpelling',
      key: TYPE_KEY,
      from: type,
      to: normalizeType(type),
      changes: { [TYPE_KEY]: normalizeType(type) },
    })
  }

  // maxspeed:reason=zone30 (taginfo Germany: 44 ways) is the kind of limit, not a reason
  const reason = tags[REASON_KEY]?.trim()
  const reasonAsType = reason === undefined ? undefined : REASON_TYPES[reason.toLowerCase()]
  if (reasonAsType !== undefined) {
    const typed = typeOf(tags).key !== undefined
    found.push({
      id: 'reasonIsType',
      key: REASON_KEY,
      from: reason,
      to: reasonAsType,
      changes: { [REASON_KEY]: undefined, ...(typed ? {} : { [TYPE_KEY]: reasonAsType }) },
    })
  }

  // maxspeed:reason:de: the reason is in local words anyway, so it belongs in maxspeed:reason
  const reasonDe = tags[REASON_DE_KEY]
  if (reasonDe !== undefined && (reason === undefined || reason === reasonDe.trim())) {
    found.push({
      id: 'reasonLanguageKey',
      key: REASON_DE_KEY,
      to: REASON_KEY,
      changes: { [REASON_DE_KEY]: undefined, [REASON_KEY]: reasonDe.trim() },
    })
  }

  for (const direction of DIRECTIONS) {
    const key = conditionalKey(direction)
    const value = tags[key]
    if (value === undefined) continue
    const cleaned = normalizeConditional(value)
    if (cleaned !== value) {
      found.push({
        id: 'conditionalSpelling',
        key,
        from: value,
        to: cleaned,
        changes: { [key]: cleaned },
      })
    }
    const base =
      tags[speedKey(direction)] ?? (direction === 'both' ? undefined : tags[speedKey('both')])
    // the rules of both directions need a speed outside them: `maxspeed`, or one per direction
    const directionSpeeds =
      tags[speedKey('forward')] !== undefined && tags[speedKey('backward')] !== undefined
    if (base === undefined && direction === 'both' && !directionSpeeds) {
      found.push({ id: 'conditionalWithoutSpeed', key })
    }
    for (const rule of parseSpeedRules(value)) {
      if (rule.condition !== '' && readTimes(rule.condition).kind === 'unreadable') {
        found.push({ id: 'unreadableCondition', key, from: rule.condition })
      }
      if (base !== undefined && normalizeSpeed(base) === rule.speed && rule.condition !== '') {
        found.push({ id: 'ruleRepeatsSpeed', key, from: `${rule.speed} @ ${rule.condition}` })
      }
    }
  }

  // the same speed both ways is `maxspeed`
  const forward = tags[speedKey('forward')]
  const backward = tags[speedKey('backward')]
  if (forward !== undefined && forward === backward) {
    const both = tags[speedKey('both')]
    if (both === undefined || both === forward) {
      found.push({
        id: 'sameBothDirections',
        key: speedKey('forward'),
        to: speedKey('both'),
        changes: {
          [speedKey('both')]: forward,
          [speedKey('forward')]: undefined,
          [speedKey('backward')]: undefined,
        },
      })
    }
  }
  const forwardRules = tags[conditionalKey('forward')]
  const backwardRules = tags[conditionalKey('backward')]
  if (
    forwardRules !== undefined &&
    backwardRules !== undefined &&
    normalizeConditional(forwardRules) === normalizeConditional(backwardRules) &&
    tags[conditionalKey('both')] === undefined
  ) {
    found.push({
      id: 'sameConditionalBothDirections',
      key: conditionalKey('forward'),
      to: conditionalKey('both'),
      changes: {
        [conditionalKey('both')]: normalizeConditional(forwardRules),
        [conditionalKey('forward')]: undefined,
        [conditionalKey('backward')]: undefined,
      },
    })
  }
  return found
}

/**
 * All fixes of `findings` as one change, applied one after another on the tags (a later fix sees the earlier ones).
 * Hints are left out.
 */
export function cleanup(tags: Tags): TagChanges {
  let current: Record<string, string | undefined> = { ...tags }
  const changes: TagChanges = {}
  // a few rounds: a key order fix gives a conditional that a later round may merge across directions
  for (let round = 0; round < 4; round++) {
    const fixes = findings(current).filter((finding) => finding.changes !== undefined)
    if (fixes.length === 0) break
    for (const fix of fixes) {
      for (const [key, value] of Object.entries(fix.changes!)) {
        changes[key] = value
        current = { ...current, [key]: value }
      }
    }
  }
  return changes
}
