/**
 * The edits of the maxspeed field on the model of @osm-editor-kit/maid-maxspeed. Pure.
 */
import {
  diffTags,
  formatSpeedRules,
  isTypeValue,
  writeMaxspeed,
  type Direction,
  type MaxspeedModel,
  type SpeedRule,
  type Tags,
} from '@osm-editor-kit/maid-maxspeed'

export type Edit = { key: string; value: string | undefined }

/** The tag edits that turn `tags` into the model */
export function editsOf(tags: Tags, model: MaxspeedModel): Edit[] {
  return Object.entries(diffTags(tags, writeMaxspeed(model, tags))).map(([key, value]) => ({
    key,
    value,
  }))
}

/** Whether a speed or a rule is tagged, in any direction */
export function hasLimit(model: MaxspeedModel): boolean {
  return (['both', 'forward', 'backward'] as const).some(
    (direction) => model[direction].speed !== '' || model[direction].rules.length > 0,
  )
}

export function setSpeed(model: MaxspeedModel, direction: Direction, speed: string): MaxspeedModel {
  return { ...model, [direction]: { ...model[direction], speed } }
}

export function setRules(
  model: MaxspeedModel,
  direction: Direction,
  rules: SpeedRule[],
): MaxspeedModel {
  return { ...model, [direction]: { ...model[direction], rules } }
}

export function setRule(
  model: MaxspeedModel,
  direction: Direction,
  index: number,
  rule: SpeedRule,
): MaxspeedModel {
  return setRules(
    model,
    direction,
    model[direction].rules.map((current, position) => (position === index ? rule : current)),
  )
}

export function removeRule(
  model: MaxspeedModel,
  direction: Direction,
  index: number,
): MaxspeedModel {
  return setRules(
    model,
    direction,
    model[direction].rules.filter((_, position) => position !== index),
  )
}

/** The common rules a mapper adds with one click; the speed is the one usually signed with them in Germany */
export const RULE_TEMPLATES = {
  school: { speed: '30', condition: 'Mo-Fr 07:00-17:00' },
  day: { speed: '30', condition: 'Mo-Fr 06:00-18:00' },
  night: { speed: '30', condition: '22:00-06:00' },
  wet: { speed: '80', condition: 'wet' },
  // an own rule starts on weekdays: a rule without a condition is no rule (`30` alone would read as a second speed)
  empty: { speed: '30', condition: 'Mo-Fr' },
} as const satisfies Record<string, SpeedRule>
export type RuleTemplate = keyof typeof RULE_TEMPLATES

export function addRule(
  model: MaxspeedModel,
  direction: Direction,
  template: RuleTemplate,
): MaxspeedModel {
  return setRules(model, direction, [...model[direction].rules, { ...RULE_TEMPLATES[template] }])
}

/**
 * Speeds per direction on or off. On: each direction starts with the common speed, the common rules stay in
 * `maxspeed:conditional` (they apply both ways). Off: one speed again, the forward speed when they differ (the backward
 * one is named in the field before, so the person sees what goes), and the rules of both directions in one list, each
 * once.
 */
export function setSplit(model: MaxspeedModel, split: boolean): MaxspeedModel {
  if (split === model.split) return model
  if (split) {
    return {
      ...model,
      split: true,
      forward: { speed: model.both.speed, rules: [] },
      backward: { speed: model.both.speed, rules: [] },
      both: { speed: '', rules: model.both.rules },
    }
  }
  const seen = new Set<string>()
  const rules = [...model.both.rules, ...model.forward.rules, ...model.backward.rules].filter(
    (rule) => {
      const text = formatSpeedRules([rule])
      if (seen.has(text)) return false
      seen.add(text)
      return true
    },
  )
  return {
    ...model,
    split: false,
    both: {
      // the speed forward as it applies (its own, else the common one); backward only where neither is tagged
      speed: model.forward.speed || model.both.speed || model.backward.speed,
      rules,
    },
    forward: { speed: '', rules: [] },
    backward: { speed: '', rules: [] },
  }
}

/**
 * The values of `maxspeed:reason` offered as buttons, in the sign's wording (the wiki asks for free text in local
 * words). Taken from taginfo Germany, `maxspeed:reason` and `maxspeed:reason:de` together, on 2026-12-08: Lärmschutz
 * 402, Brückenschäden 46, Straßenschäden 44, Luftreinhaltung 12, Seniorenheim (with Altenheim and nursing_home) 13,
 * Kinder (children) 10, Schule (school) 8, Kindergarten 6 (docs/research/maxspeed-tagging-wiki.md, section 5).
 */
export const REASONS = [
  'Lärmschutz',
  'Brückenschäden',
  'Straßenschäden',
  'Luftreinhaltung',
  'Seniorenheim',
  'Kinder',
  'Schule',
  'Kindergarten',
] as const

/**
 * The values of `maxspeed:type` offered in Germany, by use on taginfo Germany (2026-12-08). Maid writes
 * `maxspeed:type`; it reads a kind-of-limit value in `source:maxspeed` too (Tobias, 2026-12-08).
 */
export const TYPES = [
  'sign',
  'DE:urban',
  'DE:rural',
  'DE:zone30',
  'DE:zone20',
  'DE:zone10',
  'DE:bicycle_road',
  'DE:bicycle_zone',
  'DE:living_street',
  'DE:motorway',
] as const

/**
 * The model with a new kind of limit: written to `maxspeed:type`. A kind-of-limit value in `source:maxspeed` goes,
 * as it would say the same or the opposite; a free-text source (`survey`, a link) stays.
 */
export function setType(model: MaxspeedModel, type: string): MaxspeedModel {
  return {
    ...model,
    type,
    source: isTypeValue(model.source) ? '' : model.source,
  }
}

/**
 * The speeds offered as buttons for a road class (Tobias, 2026-12-08: a motorway is hardly ever 30, a residential road
 * never above 50). Germany's usual signs; any other value goes in the text field.
 */
export function suggestedSpeeds(highway: string | undefined): readonly string[] {
  // a string, not undefined: the lint's exhaustive switch would add a case that throws (a feature without highway)
  switch ((highway ?? '').replace(/_link$/, '')) {
    case 'motorway':
      return ['60', '80', '100', '120', '130', 'none']
    case 'trunk':
      return ['50', '60', '70', '80', '100', '120']
    case 'primary':
    case 'secondary':
    case 'tertiary':
      return ['30', '50', '60', '70', '80', '100']
    case 'unclassified':
      return ['30', '50', '60', '70', '100']
    case 'residential':
      return ['10', '20', '30', '50']
    case 'living_street':
    case 'pedestrian':
      return ['walk', '10', '20']
    case 'service':
    case 'track':
      return ['walk', '10', '20', '30']
    default:
      return ['20', '30', '50', '70', '100']
  }
}

/** A typed time as `HH:MM`: `7`, `07`, `730`, `0730`, `7.30`, `7:30`, `24:00`; undefined when it does not read */
export function parseTime(text: string): string | undefined {
  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?$/.exec(text.trim())
  if (!match) return undefined
  const hours = Number(match[1])
  const minutes = Number(match[2] ?? '0')
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return undefined
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * The range of a first and a last clicked hour, both included: 7 and 16 give `07:00–17:00`; a last hour before the
 * first runs over midnight (22 and 5 give `22:00–06:00`); the last hour 23 ends at `24:00`.
 */
export function hourRangeOf(first: number, last: number): { from: string; to: string } {
  const pad = (hour: number) => `${String(hour).padStart(2, '0')}:00`
  return { from: pad(first), to: pad(last + 1) }
}

/** The rules "+" offers to start from, before an own (empty) one */
export const SUGGESTED_RULES = [
  'school',
  'day',
  'night',
  'wet',
] as const satisfies readonly RuleTemplate[]

/**
 * The rules a direction shows. With the speeds per direction, each direction shows the rules of
 * `maxspeed:conditional` (they apply both ways) and its own, as one list, so a person decides each side on its own
 * (Tobias, 2026-12-09); `setDirectionRules` puts the common ones back together. Without, the field's one list.
 */
export function rulesOf(model: MaxspeedModel, direction: Direction): SpeedRule[] {
  if (!model.split || direction === 'both') return model[direction].rules
  return [...model.both.rules, ...model[direction].rules]
}

/**
 * The model with a direction's shown rules changed. With the speeds per direction, the rules both directions start
 * with go to `maxspeed:conditional`, the others to the direction's own key: a common rule changed on one side becomes
 * that side's own, and the other side keeps the old one as its own. The order of each side stays as shown.
 */
export function setDirectionRules(
  model: MaxspeedModel,
  direction: Direction,
  rules: SpeedRule[],
): MaxspeedModel {
  if (!model.split || direction === 'both') return setRules(model, direction, rules)
  const forward = direction === 'forward' ? rules : rulesOf(model, 'forward')
  const backward = direction === 'backward' ? rules : rulesOf(model, 'backward')
  // only the rules both lists start with go together: the last matching rule wins, so a rule moved in front of
  // another would change which applies (the common rules come first, `effective`)
  const text = (rule: SpeedRule) => formatSpeedRules([rule])
  let shared = 0
  while (
    shared < forward.length &&
    shared < backward.length &&
    text(forward[shared]!) === text(backward[shared]!)
  )
    shared++
  return {
    ...model,
    both: { ...model.both, rules: forward.slice(0, shared) },
    forward: { ...model.forward, rules: forward.slice(shared) },
    backward: { ...model.backward, rules: backward.slice(shared) },
  }
}

/**
 * The key of the photo that shows the speed limit sign: the Mapillary key of the traffic sign, as TILDA reads it for
 * cycle lanes and the "Street-level images" field offers it (Tobias, 2026-12-09). Not `source:maxspeed`, which holds
 * the kind of limit or free text. Per direction when the speeds are.
 */
export function signPhotoKey(direction: Direction): string {
  if (direction === 'both') return 'source:traffic_sign:mapillary'
  return `source:traffic_sign:${direction}:mapillary`
}

/** The photo ids of a key: `;` separated, without blanks */
export function photoIds(value: string | undefined): string[] {
  return (value ?? '')
    .split(';')
    .map((id) => id.trim())
    .filter((id) => id !== '')
}
