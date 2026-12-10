/**
 * The maxspeed tags of a way as one model, and back. Pure.
 *
 * Keys follow the wiki's order base:direction:conditional (docs/research/maxspeed-tagging-wiki.md, section 2):
 * `maxspeed`, `maxspeed:forward`, `maxspeed:backward`, each with its `:conditional`. TILDA reads exactly these six
 * (tilda-geo processing/topics/roads_bikelanes/maxspeed). Vehicle keys (`maxspeed:hgv`), lanes and advisory speeds
 * are not part of the model: the field leaves them alone and lists them.
 */
import { formatSpeedRules, parseSpeedRules, type SpeedRule } from './conditional.ts'

export type Direction = 'both' | 'forward' | 'backward'
export const DIRECTIONS: readonly Direction[] = ['both', 'forward', 'backward']

export type Tags = Readonly<Record<string, string | undefined>>
/** A tag edit: undefined removes the key */
export type TagChanges = Record<string, string | undefined>

export function speedKey(direction: Direction): string {
  return direction === 'both' ? 'maxspeed' : `maxspeed:${direction}`
}
export function conditionalKey(direction: Direction): string {
  return `${speedKey(direction)}:conditional`
}

export const TYPE_KEY = 'maxspeed:type'
export const SOURCE_KEY = 'source:maxspeed'
export const REASON_KEY = 'maxspeed:reason'
/** The reason in German as its own key (taginfo Germany: about 80 ways); the field moves it to `maxspeed:reason` */
export const REASON_DE_KEY = 'maxspeed:reason:de'

/**
 * A kind-of-limit value in the spelling of `maxspeed:type`: `DE:zone30`, `DE:urban`, `sign`. Fixes what taginfo
 * Germany shows for both keys: a modifier colon `DEːurban`, `DE;zone30`, `DE.zone30`, `DEurban`, a lower-case `de:`,
 * `DE:Zone30` and the `DE:zone:30` of `source:maxspeed`. Anything else comes back unchanged.
 */
export function normalizeType(value: string): string {
  let text = value.trim()
  const country = /^([A-Za-z]{2})(?:[:;.\u02d0]|(?=urban|rural|zone|motorway))(.+)$/.exec(text)
  if (country) {
    const rest = country[2]!.replace(/\u02d0/g, ':')
    text = `${country[1]!.toUpperCase()}:${rest}`
    text = text.replace(
      /^([A-Z]{2}):([A-Za-z_]+)/,
      (_, code: string, name: string) => `${code}:${name.toLowerCase()}`,
    )
    text = text.replace(/^([A-Z]{2}):zone:(\d+)$/, '$1:zone$2')
  }
  if (/^(?:traffic_)?sign$/i.test(text)) return 'sign'
  return text
}

/**
 * Whether a value names a kind of limit (`sign`, `DE:urban`, `DE:zone30`) and not a free-text source (`survey`, a
 * link). `source:maxspeed` holds both; only the first is read as the kind of limit.
 */
export function isTypeValue(value: string): boolean {
  const text = normalizeType(value)
  return text === 'sign' || /^[A-Z]{2}:[a-z_]+\d*$/.test(text)
}

/**
 * The kind of limit of the tags: `maxspeed:type`, else a kind-of-limit value in `source:maxspeed` (Tobias,
 * 2026-12-08: both are read, Maid writes `maxspeed:type`), in the spelling of `maxspeed:type`.
 */
export function typeOf(tags: Tags): { value: string; key: string | undefined } {
  const type = tags[TYPE_KEY]?.trim()
  if (type) return { value: normalizeType(type), key: TYPE_KEY }
  const source = tags[SOURCE_KEY]?.trim()
  if (source && isTypeValue(source)) return { value: normalizeType(source), key: SOURCE_KEY }
  return { value: '', key: undefined }
}

/** Every key the field writes; removing the field removes these */
export const MAXSPEED_KEYS: readonly string[] = [
  ...DIRECTIONS.flatMap((direction) => [speedKey(direction), conditionalKey(direction)]),
  TYPE_KEY,
  SOURCE_KEY,
  REASON_KEY,
]

/** The speed keys of one direction */
export type DirectionSpeeds = { speed: string; rules: SpeedRule[] }

export type MaxspeedModel = {
  /** Different speeds per direction: `maxspeed:forward|backward` (or their conditionals) are set */
  split: boolean
  both: DirectionSpeeds
  forward: DirectionSpeeds
  backward: DirectionSpeeds
  type: string
  source: string
  reason: string
}

function read(tags: Tags, direction: Direction): DirectionSpeeds {
  return {
    speed: tags[speedKey(direction)]?.trim() ?? '',
    rules: parseSpeedRules(tags[conditionalKey(direction)] ?? ''),
  }
}

export function readMaxspeed(tags: Tags): MaxspeedModel {
  const forward = read(tags, 'forward')
  const backward = read(tags, 'backward')
  return {
    split:
      forward.speed !== '' ||
      backward.speed !== '' ||
      forward.rules.length > 0 ||
      backward.rules.length > 0,
    both: read(tags, 'both'),
    forward,
    backward,
    type: tags[TYPE_KEY] ?? '',
    source: tags[SOURCE_KEY] ?? '',
    reason: tags[REASON_KEY] ?? '',
  }
}

function orUndefined(text: string): string | undefined {
  return text.trim() === '' ? undefined : text.trim()
}

/**
 * The tags of a model, as changes for all keys of MAXSPEED_KEYS (undefined removes a key). With the tags the model was
 * read from, a key the edit did not change keeps its value as written: the reader cleans what it understands and keeps
 * the rest, but an edit of one key must never rewrite another (a comment in a condition, an extra space).
 */
export function writeMaxspeed(model: MaxspeedModel, original?: Tags): TagChanges {
  const changes = modelTags(model)
  if (!original) return changes
  const before = modelTags(readMaxspeed(original))
  for (const key of Object.keys(changes)) {
    if (changes[key] === before[key]) changes[key] = original[key]
  }
  return changes
}

function modelTags(model: MaxspeedModel): TagChanges {
  const changes: TagChanges = {}
  for (const direction of DIRECTIONS) {
    const own = model[direction]
    const used = direction === 'both' || model.split
    changes[speedKey(direction)] = used ? orUndefined(own.speed) : undefined
    changes[conditionalKey(direction)] = used ? orUndefined(formatSpeedRules(own.rules)) : undefined
  }
  changes[TYPE_KEY] = orUndefined(model.type)
  changes[SOURCE_KEY] = orUndefined(model.source)
  changes[REASON_KEY] = orUndefined(model.reason)
  return changes
}

/** Only the changes that differ from the tags */
export function diffTags(tags: Tags, changes: TagChanges): TagChanges {
  const diff: TagChanges = {}
  for (const [key, value] of Object.entries(changes)) {
    if ((tags[key] ?? undefined) !== value) diff[key] = value
  }
  return diff
}

/**
 * The speed and rules that apply in one direction: the direction's own speed, else `maxspeed`; the rules of
 * `maxspeed:conditional` first, then the direction's own (the last matching rule wins, so the direction's own win).
 */
export function effective(
  model: MaxspeedModel,
  direction: 'forward' | 'backward',
): DirectionSpeeds {
  const own = model[direction]
  return {
    speed: own.speed !== '' ? own.speed : model.both.speed,
    rules: [...model.both.rules, ...own.rules],
  }
}

/** Other maxspeed keys on the way that the field does not edit (vehicle classes, lanes, advisory, misspelled keys) */
export function otherMaxspeedKeys(tags: Tags): string[] {
  return Object.keys(tags)
    .filter((key) => key.startsWith('maxspeed') || key.endsWith(':maxspeed'))
    .filter((key) => !MAXSPEED_KEYS.includes(key) && key !== 'zone:maxspeed')
    .sort()
}

/**
 * The speed a kind of limit stands for in Germany (StVO; the wiki's country table, docs/research/maxspeed-tagging-wiki.md
 * section 4; TILDA's maxspeed_from_type.lua). The way need not repeat it in `maxspeed`; the field shows it as the
 * default it understands, not as a tagged value.
 */
export const TYPE_SPEEDS: Readonly<Record<string, string>> = {
  'DE:urban': '50',
  'DE:rural': '100',
  'DE:motorway': 'none',
  'DE:zone30': '30',
  'DE:zone20': '20',
  'DE:zone10': '10',
  'DE:bicycle_road': '30',
  'DE:bicycle_zone': '30',
  'DE:living_street': 'walk',
}

/** The speed the kind of limit of the tags stands for, with the key and value it comes from */
export function impliedSpeed(tags: Tags): { speed: string; key: string; type: string } | undefined {
  const read = typeOf(tags)
  const speed = TYPE_SPEEDS[read.value]
  if (speed === undefined || read.key === undefined) return undefined
  return { speed, key: read.key, type: tags[read.key]!.trim() }
}
