/**
 * Presets for the bicycle infrastructure that TILDA recognises: one per category, and one per subcategory a mapper can
 * choose (along a road or on its own, advisory or exclusive lane). Each preset's tags are enough for TILDA's processing
 * to give its category; presets.test.ts checks that with `processBikelanes`. So the name in the inspector says what
 * TILDA will publish, and the map colour (groups.ts) matches it.
 *
 * Matching is by tags, one value per key (iD's matcher): a preset with more matching tags wins, so a footway with
 * `bicycle=yes` and `footway=sidewalk` is "Sidewalk, bicycles allowed" and not iD's Sidewalk. The subcategory that only
 * says TILDA cannot tell (`_adjoiningOrIsolated`) has no preset of its own beyond the category's: it is the category
 * without the sidepath tag. Road sides (`cycleway:right=lane`) are not presets: they are tags of the road, and the
 * TILDA section and the map show them.
 *
 * Names are messages (messages/*.json), read when the presets are made, so they follow the page's language. The
 * `terms` hold TILDA's German category names, so the search finds a preset by them in any language. The fields are those
 * of the iD preset the way otherwise is (`highway/cycleway`), read from the data the changes are applied to, so the
 * changes of other modules made before (the traffic sign field) come along; plus the sidepath field where the
 * subcategory depends on it.
 */
import type {
  FieldDefinition,
  PresetChanges,
  PresetData,
  PresetDefinition,
} from '@osm-editor-kit/maid-presets'
import { TILDA_LABELS } from '@tilda-geo/bicycle-infrastructure-tagging'
import { m } from './messages.ts'

/** The field of `is_sidepath`, which decides `_adjoining` or `_isolated`. iD has none. */
export const SIDEPATH_FIELD = 'bike_is_sidepath'

/**
 * The field of `cycleway:left:lane` and `cycleway:right:lane`: which kind of lane a road's side has. iD has none, so a
 * side set to a lane (`cycleway:right=lane`) left the next decision, exclusive or advisory, to the Tags sheet, while
 * TILDA needs it for its category (`cyclewayOnHighway_exclusive`, `_advisory`). Its keys extend those of iD's
 * `cycleway` field, so the inspector shows it as a sub row under that field, as parking's orientation under parking,
 * and opens it as soon as a side is a lane or a shared lane (`directional-group-logic.ts`, SUB_FIELD_PARENT_VALUES).
 */
export const LANE_KIND_FIELD = 'cycleway/side/lane'

/**
 * The widths of the two parts of a segregated foot and cycle path (`cycleway:width`, `footway:width`; the package's
 * `PART_WIDTH_KEYS`), right below the width of the whole way. A mapping rule, the same in every TILDA profile; a profile
 * only decides which of the widths the checklist requires (Tobias, 2026-12-15). Shown where it makes sense: on the
 * presets that offer `segregated` (iD's shared foot and cycle paths), and only when the way is segregated
 * (`prerequisiteTag`) or a part width is tagged already (iD shows a field with a value), as the iD Radnetz fork does
 * with the package's `partWidthMode`. Number fields like iD's `width`, so the measuring tape and the source line work.
 */
export const PART_WIDTH_FIELDS = ['bike_cycleway_width', 'bike_footway_width'] as const

/** The field after which the part widths go, and the field that says a preset is for a shared foot and cycle path */
const WIDTH_FIELD = 'width'
const SEGREGATED_FIELD = 'segregated'

function partWidthField(key: string, label: () => string): FieldDefinition {
  return {
    type: 'number',
    get label() {
      return label()
    },
    key,
    minValue: 0,
    prerequisiteTag: { key: 'segregated', value: 'yes' },
    geometry: ['line'],
  }
}

/** The part widths after `width`, when the list offers `segregated` and `width` and has no part width yet */
export function withPartWidths(fields: readonly string[]): string[] {
  if (!fields.includes(SEGREGATED_FIELD) || !fields.includes(WIDTH_FIELD)) return [...fields]
  if (PART_WIDTH_FIELDS.some((id) => fields.includes(id))) return [...fields]
  const at = fields.indexOf(WIDTH_FIELD) + 1
  return [...fields.slice(0, at), ...PART_WIDTH_FIELDS, ...fields.slice(at)]
}

/** The ways a part width can be tagged on: paths of their own (a road's `cycleway:width` is a side, not a part) */
const PATH_HIGHWAYS: ReadonlySet<string> = new Set(['path', 'cycleway', 'footway', 'bridleway'])

/**
 * The part widths among the more fields of a path preset that has `width` but no `segregated` field (a plain
 * cycleway or footway): not offered, but a part width tagged there anyway shows its row instead of hiding the data
 * (Tobias, 2026-12-15), under the width (the inspector's part rows).
 */
export function withPartWidthMoreFields(
  fields: readonly string[],
  moreFields: readonly string[],
  highway: string | undefined,
): string[] {
  const shown = [...fields, ...moreFields]
  if (highway === undefined || !PATH_HIGHWAYS.has(highway) || !fields.includes(WIDTH_FIELD))
    return [...moreFields]
  return [...moreFields, ...PART_WIDTH_FIELDS.filter((id) => !shown.includes(id))]
}

/** The parent field in iD's presets: the sub field goes into the more fields of every preset that has it */
const CYCLEWAY_FIELD = 'cycleway'

/** The texts are getters, read when `withChanges` runs (the page's language is set by then) */
export const BIKE_FIELDS: Record<string, FieldDefinition> = {
  [LANE_KIND_FIELD]: {
    type: 'directionalCombo',
    get label() {
      return m.field_lane_kind()
    },
    key: 'cycleway:both:lane',
    keys: ['cycleway:left:lane', 'cycleway:right:lane'],
    get options() {
      return [
        { value: 'exclusive', label: m.field_lane_kind_exclusive() },
        { value: 'advisory', label: m.field_lane_kind_advisory() },
        { value: 'pictogram', label: m.field_lane_kind_pictogram() },
      ]
    },
    customValues: false,
    geometry: ['line'],
  },
  [PART_WIDTH_FIELDS[0]]: partWidthField('cycleway:width', () => m.field_cycleway_width()),
  [PART_WIDTH_FIELDS[1]]: partWidthField('footway:width', () => m.field_footway_width()),
  [SIDEPATH_FIELD]: {
    type: 'radio',
    get label() {
      return m.field_sidepath()
    },
    key: 'is_sidepath',
    get options() {
      return [
        { value: 'yes', label: m.field_sidepath_yes() },
        { value: 'no', label: m.field_sidepath_no() },
      ]
    },
    geometry: ['line'],
  },
}

type BikePreset = {
  /** The preset id is `bicycle-infrastructure/<id>` */
  id: string
  /** The TILDA category the tags give */
  category: string
  tags: Record<string, string>
  geometry?: PresetDefinition['geometry']
  /** The iD preset whose fields the preset shows */
  base: string
  icon: string
  name: () => string
  /** With the sidepath field among the fields */
  sidepathField?: boolean
}

const CYCLEWAY = { highway: 'cycleway' }
const SHARED = { highway: 'path', bicycle: 'designated', foot: 'designated', segregated: 'no' }
const SEGREGATED = {
  highway: 'path',
  bicycle: 'designated',
  foot: 'designated',
  segregated: 'yes',
}
const FOOTWAY = { highway: 'footway', bicycle: 'yes' }
const ROAD = { highway: 'residential', bicycle_road: 'yes' }
const LANE = { highway: 'cycleway', cycleway: 'lane' }

/** The presets, in the order of TILDA's legend: bicycles alone, then with people on foot */
export const BIKE_PRESET_LIST: readonly BikePreset[] = [
  {
    id: 'cycleway/adjoining',
    category: 'cycleway_adjoining',
    tags: { ...CYCLEWAY, is_sidepath: 'yes' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_cycleway_adjoining(),
    sidepathField: true,
  },
  {
    id: 'cycleway/isolated',
    category: 'cycleway_isolated',
    tags: { ...CYCLEWAY, is_sidepath: 'no' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_cycleway_isolated(),
    sidepathField: true,
  },
  {
    id: 'cycleway/protected',
    category: 'cyclewayOnHighwayProtected',
    tags: { ...CYCLEWAY, is_sidepath: 'yes', 'separation:left': 'bollard' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_cycleway_protected(),
  },
  {
    id: 'lane',
    category: 'cyclewayOnHighway_advisoryOrExclusive',
    tags: LANE,
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_lane(),
  },
  {
    id: 'lane/exclusive',
    category: 'cyclewayOnHighway_exclusive',
    tags: { ...LANE, 'cycleway:lane': 'exclusive' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_lane_exclusive(),
  },
  {
    id: 'lane/advisory',
    category: 'cyclewayOnHighway_advisory',
    tags: { ...LANE, 'cycleway:lane': 'advisory' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_lane_advisory(),
  },
  {
    id: 'shared-lane',
    category: 'sharedMotorVehicleLane',
    tags: { ...CYCLEWAY, cycleway: 'shared_lane' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_shared_lane(),
  },
  {
    id: 'link',
    category: 'cyclewayLink',
    tags: { ...CYCLEWAY, cycleway: 'link' },
    base: 'highway/cycleway',
    icon: 'fas-biking',
    name: () => m.preset_link(),
  },
  {
    id: 'bicycle-road',
    category: 'bicycleRoad',
    tags: ROAD,
    base: 'highway/residential',
    icon: 'fas-biking',
    name: () => m.preset_bicycle_road(),
  },
  {
    id: 'bicycle-road/destination',
    category: 'bicycleRoad_vehicleDestination',
    tags: { ...ROAD, motor_vehicle: 'destination' },
    base: 'highway/residential',
    icon: 'fas-biking',
    name: () => m.preset_bicycle_road_destination(),
  },
  {
    id: 'segregated',
    category: 'footAndCyclewaySegregated_adjoiningOrIsolated',
    tags: SEGREGATED,
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_segregated(),
    sidepathField: true,
  },
  {
    id: 'segregated/adjoining',
    category: 'footAndCyclewaySegregated_adjoining',
    tags: { ...SEGREGATED, is_sidepath: 'yes' },
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_segregated_adjoining(),
    sidepathField: true,
  },
  {
    id: 'segregated/isolated',
    category: 'footAndCyclewaySegregated_isolated',
    tags: { ...SEGREGATED, is_sidepath: 'no' },
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_segregated_isolated(),
    sidepathField: true,
  },
  {
    id: 'shared',
    category: 'footAndCyclewayShared_adjoiningOrIsolated',
    tags: SHARED,
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_shared(),
    sidepathField: true,
  },
  {
    id: 'shared/adjoining',
    category: 'footAndCyclewayShared_adjoining',
    tags: { ...SHARED, is_sidepath: 'yes' },
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_shared_adjoining(),
    sidepathField: true,
  },
  {
    id: 'shared/isolated',
    category: 'footAndCyclewayShared_isolated',
    tags: { ...SHARED, is_sidepath: 'no' },
    base: 'highway/path/bicycle_foot',
    icon: 'temaki-pedestrian_and_cyclist',
    name: () => m.preset_shared_isolated(),
    sidepathField: true,
  },
  {
    id: 'footway',
    category: 'footwayBicycleYes_adjoiningOrIsolated',
    tags: FOOTWAY,
    base: 'highway/footway',
    icon: 'temaki-pedestrian',
    name: () => m.preset_footway(),
    sidepathField: true,
  },
  {
    id: 'footway/sidewalk',
    category: 'footwayBicycleYes_adjoining',
    tags: { ...FOOTWAY, footway: 'sidewalk' },
    base: 'highway/footway/sidewalk',
    icon: 'temaki-pedestrian',
    name: () => m.preset_footway_sidewalk(),
  },
  {
    id: 'footway/isolated',
    category: 'footwayBicycleYes_isolated',
    tags: { ...FOOTWAY, is_sidepath: 'no' },
    base: 'highway/footway',
    icon: 'temaki-pedestrian',
    name: () => m.preset_footway_isolated(),
    sidepathField: true,
  },
  {
    id: 'pedestrian',
    category: 'pedestrianAreaBicycleYes',
    tags: { highway: 'pedestrian', bicycle: 'yes' },
    geometry: ['line', 'area'],
    base: 'highway/pedestrian_line',
    icon: 'temaki-pedestrian',
    name: () => m.preset_pedestrian(),
  },
]

export function presetId(preset: Pick<BikePreset, 'id'>) {
  return `bicycle-infrastructure/${preset.id}`
}

/** TILDA's German name of a category, as a search term; HTML soft hyphens removed */
function tildaName(category: string) {
  return TILDA_LABELS.de[`category=${category}`]?.replaceAll('&shy;', '')
}

type FieldLists = { fields?: readonly string[]; moreFields?: readonly string[] }

/** The field lists of a preset of the data; empty when the data has no such preset */
function fieldListsOf(data: PresetData, id: string): FieldLists {
  const raw = data.presets[id]
  if (typeof raw !== 'object' || raw === null) return {}
  const { fields, moreFields } = raw as FieldLists
  return { fields, moreFields }
}

function definition(preset: BikePreset, data: PresetData): PresetDefinition {
  const base = fieldListsOf(data, preset.base)
  const fields = withPartWidths(base.fields ?? [])
  if (preset.sidepathField && !fields.includes(SIDEPATH_FIELD)) fields.push(SIDEPATH_FIELD)
  const terms = ['bicycle', 'cycle', 'tilda', 'radinfrastruktur']
  const german = tildaName(preset.category)
  if (german) terms.push(german)
  return {
    get name() {
      return preset.name()
    },
    tags: preset.tags,
    addTags: preset.tags,
    geometry: preset.geometry ?? ['line'],
    icon: preset.icon,
    terms,
    fields,
    moreFields: withPartWidthMoreFields(fields, base.moreFields ?? [], preset.tags.highway),
  }
}

/**
 * The app's preset changes for the data they are applied to: `withChanges(data, bikePresetChanges(data))`, after the
 * traffic signs' changes, so the presets show their fields
 */
export function bikePresetChanges(data: PresetData): PresetChanges {
  return {
    fields: BIKE_FIELDS,
    presets: Object.fromEntries(
      BIKE_PRESET_LIST.map((preset) => [presetId(preset), definition(preset, data)]),
    ),
    presetEdits: mergeEdits(partWidthEdits(data), laneKindEdits(data)),
  }
}

type Edits = NonNullable<PresetChanges['presetEdits']>

/** Two sets of edits; a preset in both gets the edits of both, the lists of both joined */
function mergeEdits(a: Edits, b: Edits): Edits {
  const merged: Record<string, Edits[string]> = { ...a }
  for (const [id, edit] of Object.entries(b)) {
    const before: Record<string, unknown> = { ...merged[id] }
    for (const [name, value] of Object.entries(edit ?? {}))
      before[name] =
        Array.isArray(value) && Array.isArray(before[name]) ? [...before[name], ...value] : value
    merged[id] = before as Edits[string]
  }
  return merged
}

/** The part widths after `width` in every preset of the data for a shared foot and cycle path */
function partWidthEdits(data: PresetData): NonNullable<PresetChanges['presetEdits']> {
  const edits: Record<string, NonNullable<PresetChanges['presetEdits']>[string]> = {}
  for (const id of Object.keys(data.presets)) {
    const { fields = [], moreFields = [] } = fieldListsOf(data, id)
    if (withPartWidths(fields).length !== fields.length) {
      edits[id] = {
        addFields: PART_WIDTH_FIELDS.map((field, i) => ({
          id: field,
          after: i === 0 ? WIDTH_FIELD : PART_WIDTH_FIELDS[0],
        })),
      }
      continue
    }
    const more = withPartWidthMoreFields(fields, moreFields, highwayOf(data, id))
    if (more.length !== moreFields.length)
      edits[id] = { addMoreFields: more.slice(moreFields.length) }
  }
  return edits
}

/** The `highway` tag of a preset of the data */
function highwayOf(data: PresetData, id: string): string | undefined {
  const raw = data.presets[id]
  if (typeof raw !== 'object' || raw === null) return undefined
  const tags = (raw as { tags?: Record<string, string> }).tags
  return tags?.highway
}

/** The kind of lane after `cycleway` in the more fields of every preset of the data that offers `cycleway` */
function laneKindEdits(data: PresetData): NonNullable<PresetChanges['presetEdits']> {
  const edits: Record<string, NonNullable<PresetChanges['presetEdits']>[string]> = {}
  for (const id of Object.keys(data.presets)) {
    const { fields, moreFields } = fieldListsOf(data, id)
    const lists = [...(fields ?? []), ...(moreFields ?? [])]
    if (!lists.includes(CYCLEWAY_FIELD) || lists.includes(LANE_KIND_FIELD)) continue
    const after = moreFields?.includes(CYCLEWAY_FIELD) ? CYCLEWAY_FIELD : undefined
    edits[id] = { addMoreFields: [after ? { id: LANE_KIND_FIELD, after } : LANE_KIND_FIELD] }
  }
  return edits
}
