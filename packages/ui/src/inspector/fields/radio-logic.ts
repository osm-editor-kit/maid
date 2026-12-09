import { m } from '@osm-editor-kit/maid-i18n'
import type { Field, Tags } from '@osm-editor-kit/maid-presets'
import { isUnsetOption, type TagEdit } from '../logic.ts'
import ACCESS_IMPLIED from './access-implied.json'
import { multipleValues, mixedOf } from './mixed-logic.ts'
import type { CombinedTags } from './shared.ts'

/**
 * Radio fields (radio, structureRadio), as iD's radio.js. A radio over one `key` shows its options
 * and writes the key. A radio over `keys` (structureRadio: bridge, tunnel, ...) has no `key`: each
 * key is an option, and the chosen one is the key that is set to something other than `no`.
 */

/**
 * One button of a radio. `raw` marks a value that is no option: shown in quotes and italics. `some` marks a
 * value that only some of several features have (absent when false).
 */
export type RadioChoice = { value: string; label: string; raw: boolean; some?: boolean }

/** The layer a structure gets by default (iD radio.js:333-346). Other structures have none. */
const DEFAULT_LAYER: Record<string, string> = { bridge: '1', tunnel: '-1' }

function isSet(value: string | undefined): value is string {
  return value !== undefined && value !== ''
}

/** A key of a radio over keys counts as chosen when it is set to something other than `no`. */
function isChosenKey(value: string | undefined): value is string {
  return isSet(value) && value.toLowerCase() !== 'no'
}

/** The options in the order they are shown. A radio over keys shows its keys, labelled from the options when they name them. */
export function radioOptions(field: Field) {
  if (field.key !== undefined) {
    return field.options
      .filter((option) => !isUnsetOption(option))
      .map((option) => ({ value: option.value, label: option.label }))
  }
  return (field.keys ?? []).map((key) => ({
    value: key,
    label: field.options.find((option) => option.value === key)?.label ?? key,
  }))
}

/**
 * The chosen value. For a radio over one key, that key's value (even when no option has it). For a
 * radio over keys, the one key that is chosen; none when no key or several are.
 */
export function radioChosen(field: Field, tags: Tags) {
  if (field.key !== undefined) {
    const value = tags[field.key]
    return isSet(value) ? value : undefined
  }
  const chosen = (field.keys ?? []).filter((key) => isChosenKey(tags[key]))
  return chosen.length === 1 ? chosen[0] : undefined
}

/**
 * The values that some of several features have, for a radio: the mixed values of its key, or the keys of a
 * radio over keys that are mixed. Empty for one feature.
 */
export function someValuesOf(field: Field, combined: CombinedTags | undefined): string[] {
  if (field.key !== undefined) return [...(mixedOf(combined, field.key)?.values ?? [])]
  return (field.keys ?? []).filter((key) => mixedOf(combined, key) !== undefined)
}

/**
 * The buttons: the options, plus the chosen value as a raw button when no option has it. Several features:
 * a value that some of them have is marked `some`, and a mixed value that no option has is a raw button too.
 * No button is chosen while the key is mixed (radioChosen gives none).
 */
export function radioChoices(field: Field, tags: Tags, combined?: CombinedTags) {
  const choices: RadioChoice[] = radioOptions(field).map((option) => ({ ...option, raw: false }))
  const chosen = radioChosen(field, tags)
  if (field.key !== undefined && chosen !== undefined) {
    if (!choices.some((choice) => choice.value === chosen)) {
      choices.push({ value: chosen, label: chosen, raw: true })
    }
  }
  const some = someValuesOf(field, combined)
  const marked: RadioChoice[] = choices.map((choice) =>
    some.includes(choice.value) ? { ...choice, some: true } : choice,
  )
  const extra: RadioChoice[] = some
    .filter((value) => !choices.some((choice) => choice.value === value))
    .map((value) => ({ value, label: value, raw: true, some: true }))
  return [...marked, ...extra]
}

/** The edit that makes a key hold `value` (undefined removes it), or none when it holds that already. */
function edit(tags: Tags, key: string, value: string | undefined) {
  return (tags[key] ?? '') === (value ?? '') ? [] : [{ key, value }]
}

/**
 * The layer a structure asks for, given its type and the layer as it is. A bridge keeps a layer
 * above 0 and otherwise gets 1; a tunnel (not of type building_passage) keeps a layer below 0 and
 * otherwise gets -1. Other structures ask for none (undefined).
 */
export function structureLayer(
  structure: string | undefined,
  type: string | undefined,
  layer: string | undefined,
) {
  const current = isSet(layer) && layer.trim() !== '' ? Number(layer) : Number.NaN
  if (structure === 'bridge') return current > 0 ? layer : DEFAULT_LAYER.bridge
  if (structure === 'tunnel' && type !== 'building_passage') {
    return current < 0 ? layer : DEFAULT_LAYER.tunnel
  }
  return undefined
}

/**
 * The layer edits that go with a structure: its layer when it asks for one, else the removal of
 * the layer when it still is the default of the structure left (`previous`). A layer that the user
 * set to another value is kept.
 */
function layerEdits(
  tags: Tags,
  structure: string | undefined,
  type: string | undefined,
  previous: string | undefined,
) {
  const wanted = structureLayer(structure, type, tags.layer)
  if (wanted !== undefined) return edit(tags, 'layer', wanted)
  const old = previous === undefined ? undefined : DEFAULT_LAYER[previous]
  if (old !== undefined && tags.layer === old) return [{ key: 'layer', value: undefined }]
  return []
}

/**
 * The tag edits for choosing `choice`; undefined clears the radio. A radio over one key writes that
 * key. A radio over keys writes the chosen key (its value when it is set to something but no, else
 * yes) and removes every other key. A structureRadio also sets or removes its layer. Only the keys
 * whose value changes are returned, one edit each.
 */
export function radioWrite(field: Field, tags: Tags, choice: string | undefined) {
  if (field.key !== undefined) return edit(tags, field.key, choice)
  const edits: TagEdit[] = []
  for (const key of field.keys ?? []) {
    const value = key === choice ? (isChosenKey(tags[key]) ? tags[key] : 'yes') : undefined
    edits.push(...edit(tags, key, value))
  }
  if (field.type === 'structureRadio') {
    const current = choice === undefined ? undefined : tags[choice]
    const type = choice === undefined ? undefined : isChosenKey(current) ? current : 'yes'
    edits.push(...layerEdits(tags, choice, type, radioChosen(field, tags)))
  }
  return edits
}

/** The edits for a click on `value`: choosing the chosen one again clears the radio (iD's None). */
export function radioPick(field: Field, tags: Tags, value: string) {
  const chosen = radioChosen(field, tags)
  return radioWrite(field, tags, chosen === value ? undefined : value)
}

/**
 * The edits when the type of a structure (bridge or tunnel) is set. The type is the structure's own
 * key value; clearing it gives yes. The layer follows the type: a tunnel of type building_passage
 * loses its default layer, and a bridge or tunnel without a layer gets its default.
 */
export function structureTypeEdits(structure: string, tags: Tags, type: string | undefined) {
  const value = type === undefined || type.trim() === '' ? 'yes' : type
  return [...edit(tags, structure, value), ...layerEdits(tags, structure, value, structure)]
}

/**
 * Access (iD access.js). One row per key; each row's options are the access values, with the
 * list cut per key as iD does (access: no yes and no designated; bicycle: plus dismount). The labels
 * are those of iD's access field (yes "Allowed", no "Prohibited", ...).
 */
const accessValues = (): { value: string; label: string }[] => [
  { value: 'yes', label: m.ui_access_yes() },
  { value: 'no', label: m.ui_access_no() },
  { value: 'designated', label: m.ui_access_designated() },
  { value: 'permissive', label: m.ui_access_permissive() },
  { value: 'destination', label: m.ui_access_destination() },
  { value: 'customers', label: m.ui_access_customers() },
  { value: 'private', label: m.ui_access_private() },
  { value: 'permit', label: m.ui_access_permit() },
  { value: 'unknown', label: m.ui_unknown() },
]

/** The keys whose rows also offer use_sidepath (Maid's addition: iD lists it nowhere, the wiki documents it for these). */
const SIDEPATH_KEYS = new Set(['foot', 'bicycle', 'horse'])

/**
 * The options of one access row (access.js:85-112): access has no yes and no designated, bicycle
 * gets dismount before the last four (as iD's splice). Foot, bicycle and horse also offer use_sidepath, dog
 * leashed and unleashed.
 */
export function accessOptions(key: string) {
  const all = accessValues()
  const options =
    key === 'access'
      ? all.filter((option) => option.value !== 'yes' && option.value !== 'designated')
      : all
  if (key === 'bicycle') {
    options.splice(options.length - 4, 0, { value: 'dismount', label: m.ui_access_dismount() })
  }
  if (SIDEPATH_KEYS.has(key))
    options.push({ value: 'use_sidepath', label: m.ui_access_use_sidepath() })
  // dog: the values of the schema's dog field besides yes and no
  if (key === 'dog') {
    options.push(
      { value: 'leashed', label: m.ui_access_leashed() },
      { value: 'unleashed', label: m.ui_access_unleashed() },
    )
  }
  return options
}

/**
 * The text of an access value in a row of `key`: its option's label, else the label of any access value (the
 * access row's implied yes is "Allowed", though yes is not among its options), else the value as it is.
 */
export function accessValueLabel(key: string, value: string) {
  const labelled = [...accessOptions(key), ...accessOptions('bicycle')]
  return labelled.find((option) => option.value === value)?.label ?? value
}

type AccessRules = Record<string, Record<string, Record<string, string>>>

/**
 * The access a way or barrier gives when the key is not tagged, per region: `global`, and later a region
 * (ISO 3166 code) with only what differs there. Data, not code, so that it can be extracted and made
 * country-specific: access-implied.json.
 */
const ACCESS_RULES: Record<string, AccessRules> = ACCESS_IMPLIED.regions

/** The rule of `tagKey=value` for `key`: the region's own first, then global. */
function accessRule(region: string | undefined, tagKey: string, value: string, key: string) {
  const own = region === undefined ? undefined : ACCESS_RULES[region]?.[tagKey]?.[value]?.[key]
  return own ?? ACCESS_RULES.global?.[tagKey]?.[value]?.[key]
}

/** The tag keys the rules look at, in order: global's, then any a region adds. */
function ruleTagKeys(region: string | undefined) {
  const keys = Object.keys(ACCESS_RULES.global ?? {})
  const extra = region === undefined ? [] : Object.keys(ACCESS_RULES[region] ?? {})
  return [...new Set([...keys, ...extra])]
}

/**
 * An access value and where it comes from: the key's own tag, another tag of the feature (`access`,
 * `vehicle`, `motorroad`), or a default rule (the table, access=yes).
 */
export type ImpliedAccess =
  | { value: string; from: 'own' }
  | { value: string; from: 'tag'; key: string }
  | { value: string; from: 'default' }

/**
 * The access value a key would have from the tags, and its source (iD's getPlaceholder,
 * access.js:318-349): its own value; motorroad=yes for foot, bicycle and horse gives no; vehicle for
 * bicycle and motor_vehicle; access; then the rule of the highway or barrier value
 * (access-implied.json). access is yes unless there is a barrier. Undefined when none applies.
 */
export function impliedAccessOf(
  tags: Tags,
  key: string,
  region?: string,
): ImpliedAccess | undefined {
  const own = tags[key]
  if (own) return { value: own, from: 'own' }
  if (tags.motorroad === 'yes' && (key === 'foot' || key === 'bicycle' || key === 'horse')) {
    return { value: 'no', from: 'tag', key: 'motorroad' }
  }
  if (tags.vehicle && (key === 'bicycle' || key === 'motor_vehicle')) {
    return { value: tags.vehicle, from: 'tag', key: 'vehicle' }
  }
  if (tags.access) return { value: tags.access, from: 'tag', key: 'access' }
  for (const tagKey of ruleTagKeys(region)) {
    const value = tags[tagKey]
    if (!value) continue
    const implied = accessRule(region, tagKey, value, key)
    if (implied) return { value: implied, from: 'default' }
  }
  if (key === 'access' && !tags.barrier) return { value: 'yes', from: 'default' }
  return undefined
}

/** The access value a key would have from the tags (impliedAccessOf without its source). */
export function impliedAccess(tags: Tags, key: string, region?: string) {
  return impliedAccessOf(tags, key, region)?.value
}

/**
 * The text of an implied access value as the row's placeholder: "Allowed (default)" for a rule,
 * "Private (from access)" for a value taken from another tag, the label alone for the key's own value.
 */
export function impliedAccessText(key: string, implied: ImpliedAccess | undefined) {
  if (implied === undefined) return ''
  const label = accessValueLabel(key, implied.value)
  if (implied.from === 'default') return m.ui_value_default({ value: label })
  if (implied.from === 'tag') return m.ui_value_from({ value: label, key: implied.key })
  return label
}

/**
 * The placeholder text of an access row (impliedAccessText of accessPlaceholder's value). Several
 * features that agree on value and source: that source; on the value only: the label alone; that
 * disagree: "Multiple values".
 */
export function accessPlaceholderText(key: string, tags: Tags, features?: readonly Tags[]) {
  const value = accessPlaceholder(key, tags, features)
  if (value === undefined) return ''
  if (value === multipleValues()) return value
  if (features === undefined || features.length < 2) {
    return impliedAccessText(key, impliedAccessOf(tags, key))
  }
  const sources = new Set(
    features.map((feature) => {
      const implied = impliedAccessOf(feature, key)
      return implied?.from === 'tag' ? `tag:${implied.key}` : implied?.from
    }),
  )
  const first = impliedAccessOf(features[0] ?? tags, key)
  return sources.size === 1 ? impliedAccessText(key, first) : accessValueLabel(key, value)
}

/**
 * The placeholder of an access row. One feature, or no features given: the implied value (impliedAccess), as
 * before. Several features: the implied value when all of them agree (undefined when none implies one), else
 * "Multiple values" (iD access.js 287-301; the features are iD's allTags).
 */
export function accessPlaceholder(
  key: string,
  tags: Tags,
  features?: readonly Tags[],
): string | undefined {
  if (features === undefined || features.length < 2) return impliedAccess(tags, key)
  const implied = new Set(features.map((feature) => impliedAccess(feature, key)))
  if (implied.size === 1) return features.map((feature) => impliedAccess(feature, key))[0]
  return multipleValues()
}
