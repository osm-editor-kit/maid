/**
 * The traffic sign fields of roads, cycleways, paths and footways, as the Radnetz fork shows them (its WORKDOC
 * features 2, 15 and 27), and of a sign as a point (`highway/traffic_sign`, `traffic_sign`), so a node shows the same
 * picker with the sign images as a way. The field ids are new (`traffic_sign_*`): the base `traffic_sign` field stays
 * in the data, the sign presets get `traffic_sign_node` in its place.
 *
 * The way's sign is a field; the directions and the side keys of bike lanes and sidewalks are "more fields": they
 * show once they have a value, or when they are added under "Add field" (`fieldsFor` in maid-presets).
 */
import type { PresetChanges } from '@osm-editor-kit/maid-presets'
import { m } from './messages.ts'

/** The field type the module registers. Not an id-tagging-schema type: this module brings the field. */
export const TRAFFIC_SIGN_FIELD_TYPE = 'trafficSign'

type SignField = NonNullable<PresetChanges['fields']>[string]
type SignPresetEdit = NonNullable<PresetChanges['presetEdits']>[string]

/** The label is a function: it is read when `withChanges` runs, after the page's language is set (a getter) */
function signField(key: string, label: () => string, geometry: SignField['geometry'] = ['line']) {
  return {
    type: TRAFFIC_SIGN_FIELD_TYPE,
    get label() {
      return label()
    },
    key,
    geometry,
    snakeCase: false,
    caseSensitive: true,
  } satisfies SignField
}

/** Field id → definition. The ids are ours, the keys are OSM's. */
export const TRAFFIC_SIGN_FIELDS = {
  traffic_sign_way: signField('traffic_sign', m.traffic_sign_field_way),
  traffic_sign_node: signField('traffic_sign', m.traffic_sign_field_way, ['point', 'vertex']),
  traffic_sign_forward: signField('traffic_sign:forward', m.traffic_sign_field_forward),
  traffic_sign_backward: signField('traffic_sign:backward', m.traffic_sign_field_backward),
  cycleway_left_traffic_sign: signField(
    'cycleway:left:traffic_sign',
    m.traffic_sign_field_cycleway_left,
  ),
  cycleway_right_traffic_sign: signField(
    'cycleway:right:traffic_sign',
    m.traffic_sign_field_cycleway_right,
  ),
  cycleway_both_traffic_sign: signField(
    'cycleway:both:traffic_sign',
    m.traffic_sign_field_cycleway_both,
  ),
  sidewalk_left_traffic_sign: signField(
    'sidewalk:left:traffic_sign',
    m.traffic_sign_field_sidewalk_left,
  ),
  sidewalk_right_traffic_sign: signField(
    'sidewalk:right:traffic_sign',
    m.traffic_sign_field_sidewalk_right,
  ),
  sidewalk_both_traffic_sign: signField(
    'sidewalk:both:traffic_sign',
    m.traffic_sign_field_sidewalk_both,
  ),
} satisfies Record<string, SignField>

/**
 * The roads of the fork's feature 15 ("trunk … living_street, service"). Since id-tagging-schema 7 every preset has its
 * field list written out (no `{highway/primary}` references), so each road is named here.
 */
export const ROAD_PRESETS = [
  'highway/trunk',
  'highway/primary',
  'highway/secondary',
  'highway/tertiary',
  'highway/unclassified',
  'highway/residential',
  'highway/road',
  'highway/living_street',
  'highway/service',
] as const

/** Ways that are signed on their own: a bike path, a foot and cycle path, a footway */
export const PATH_PRESETS = ['highway/cycleway', 'highway/path', 'highway/footway'] as const

const DIRECTION_FIELDS = ['traffic_sign_forward', 'traffic_sign_backward'] as const
const SIDE_FIELDS = [
  'cycleway_left_traffic_sign',
  'cycleway_right_traffic_sign',
  'cycleway_both_traffic_sign',
  'sidewalk_left_traffic_sign',
  'sidewalk_right_traffic_sign',
  'sidewalk_both_traffic_sign',
] as const

/** A road: the way's sign, and its directions and the signs of its bike lanes and sidewalks */
const roadEdit: SignPresetEdit = {
  addFields: ['traffic_sign_way'],
  addMoreFields: [...DIRECTION_FIELDS, ...SIDE_FIELDS],
}

/** The presets of a sign as a point: the picker in place of the base field's text input, at the same place */
export const SIGN_PRESETS = ['highway/traffic_sign', 'traffic_sign'] as const

const signEdit: SignPresetEdit = {
  // the schema's list with the picker first (a remove runs before an add, so `before: 'traffic_sign'` cannot work)
  setFields: ['traffic_sign_node', 'traffic_sign/direction', 'direction_point'],
}

/** A path: the way's sign, and its directions */
const pathEdit: SignPresetEdit = {
  addFields: ['traffic_sign_way'],
  addMoreFields: [...DIRECTION_FIELDS],
}

/**
 * The changes to the default presets: `withChanges(defaultPresetData, trafficSignPresetChanges)`.
 * Field order: the way's sign goes last among the fields (the fork puts it after the width; not done here).
 */
export const trafficSignPresetChanges: PresetChanges = {
  fields: TRAFFIC_SIGN_FIELDS,
  presetEdits: {
    ...Object.fromEntries(ROAD_PRESETS.map((id) => [id, roadEdit])),
    ...Object.fromEntries(PATH_PRESETS.map((id) => [id, pathEdit])),
    ...Object.fromEntries(SIGN_PRESETS.map((id) => [id, signEdit])),
  },
}
