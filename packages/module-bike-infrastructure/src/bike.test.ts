import { afterEach, describe, expect, test } from 'bun:test'
import { setLocale } from '@osm-editor-kit/maid-i18n'
import { createPresets, withChanges } from '@osm-editor-kit/maid-presets'
import { defaultPresetData } from '@osm-editor-kit/maid-presets/default'
import { lensStyle } from '@osm-editor-kit/maid-style'
import { processBikelanes } from '@tilda-geo/bicycle-infrastructure'
import { bikeCollection, type GraphEntity, type GraphLike } from './collect.ts'
import { bikeWayFeatures, signParts, signPoint, signRotation, type BikeWay } from './features.ts'
import { ALL_CATEGORIES, GROUPS, groupOf, NO_INFRASTRUCTURE } from './groups.ts'
import {
  BIKE_LAYERS,
  SIDEWALK_EXTRA,
  SIGN_GAP,
  SIGN_SIZE,
  SIGN_SIZE_SELECTED,
  sideOffset,
  signLook,
} from './layers.ts'
import { bikeInfrastructureLens, sideReach } from './lens.ts'
import {
  BIKE_PRESET_LIST,
  bikePresetChanges,
  LANE_KIND_FIELD,
  PART_WIDTH_FIELDS,
  presetId,
  SIDEPATH_FIELD,
} from './presets.ts'
import { bikeInfraShown, connectBikeInfra, showsBikeInfra } from './shown.ts'

const LINE: [number, number][] = [
  [13.4, 52.5],
  [13.401, 52.5],
]
const way = (tags: Record<string, string>, id = 'w1'): BikeWay => ({ id, tags, coordinates: LINE })

describe('groups', () => {
  test('every TILDA category has a group or is one without infrastructure', () => {
    const none: readonly string[] = NO_INFRASTRUCTURE
    for (const category of ALL_CATEGORIES) {
      expect(groupOf(category) !== undefined || none.includes(category)).toBe(true)
    }
  })

  test('a category is in one group only, and every grouped category exists', () => {
    const seen = GROUPS.flatMap((group) => group.categories)
    expect(new Set(seen).size).toBe(seen.length)
    for (const category of seen) expect(ALL_CATEGORIES).toContain(category)
  })

  test('blue for bicycles alone, pink for paths shared with people on foot', () => {
    expect(groupOf('cycleway_adjoining')?.colour).toBe('#174ed9')
    expect(groupOf('cyclewayOnHighway_exclusive')?.colour).toBe('#0098f0')
    expect(groupOf('footAndCyclewayShared_isolated')?.colour).toBe('#e949ac')
    expect(groupOf('footwayBicycleYes_adjoining')?.dashed).toBe(true)
  })
})

describe('features', () => {
  test('a sidewalk with bicycles allowed and its sign (the way of the report, w896061943)', () => {
    const features = bikeWayFeatures(
      way({
        highway: 'footway',
        footway: 'sidewalk',
        bicycle: 'yes',
        traffic_sign: 'DE:239,1022-10',
      }),
    )
    expect(features.map((f) => f.properties)).toEqual([
      {
        kind: 'infra',
        wayId: 'w1',
        side: 'self',
        category: 'footwayBicycleYes_adjoining',
        group: 'footwayBicycle',
        colour: '#f08ed5',
        dashed: true,
        sidepath: 'yes',
        sign: 'DE:239,1022-10',
        // a way of its own should say how it is ridden: not tagged (ridingDirection)
        dir: 0,
      },
      { kind: 'sign', wayId: 'w1', side: 'self', sign: 'DE:239,1022-10', rotate: 0 },
    ])
  })

  test('road sides: a lane on the right, a sidewalk with bicycles allowed on the left, a separate cycleway', () => {
    const features = bikeWayFeatures(
      way({
        highway: 'secondary',
        'cycleway:right': 'lane',
        'cycleway:right:lane': 'exclusive',
        'sidewalk:left': 'yes',
        'sidewalk:left:bicycle': 'yes',
        'cycleway:left': 'separate',
      }),
    )
    const parts = features.map((f) => [
      f.properties.kind,
      f.properties.side,
      'prefix' in f.properties ? f.properties.prefix : undefined,
      'category' in f.properties ? f.properties.category : undefined,
    ])
    expect(parts).toContainEqual(['infra', 'right', 'cycleway', 'cyclewayOnHighway_exclusive'])
    expect(parts).toContainEqual(['infra', 'left', 'sidewalk', 'footwayBicycleYes_adjoining'])
    expect(parts).toContainEqual(['separate', 'left', 'cycleway', undefined])
  })

  test('no features for a road without bicycle infrastructure, a non-highway or a point-like way', () => {
    expect(bikeWayFeatures(way({ highway: 'residential' }))).toEqual([])
    expect(bikeWayFeatures(way({ building: 'yes' }))).toEqual([])
    expect(
      bikeWayFeatures({ id: 'w', tags: { highway: 'cycleway' }, coordinates: [LINE[0]!] }),
    ).toEqual([])
  })

  test('the tags of the way are not changed by the processing', () => {
    const tags = { highway: 'secondary', 'cycleway:both': 'lane' }
    bikeWayFeatures(way(tags))
    expect(tags).toEqual({ highway: 'secondary', 'cycleway:both': 'lane' })
  })

  test('sign parts carry the country over and leave out none', () => {
    expect(signParts('DE:239,1022-10')).toEqual(['DE:239', 'DE:1022-10'])
    expect(signParts('DE:240;DE:1020-30')).toEqual(['DE:240', 'DE:1020-30'])
    expect(signParts('none')).toEqual([])
  })

  test('a sign stands on the way, and a side sign knows which way is its side of the road', () => {
    const [lon, lat] = signPoint(LINE, 'self')!.at
    expect(lon).toBeCloseTo(13.4005, 6)
    expect(lat).toBeCloseTo(52.5, 6)
    expect(signPoint(LINE, 'self')!.above).toBeUndefined()
    // eastbound: the image is not turned, its top is north, the left of the way
    expect(signPoint(LINE, 'left')!.above).toBe(true)
    expect(signPoint(LINE, 'right')!.above).toBe(false)
    // westbound: the image is turned round to stay upright, its top is north, now the right of the way
    const west = [...LINE].reverse()
    expect(signPoint(west, 'left')!.above).toBe(false)
    expect(signPoint(west, 'right')!.above).toBe(true)
  })

  test('a side sign goes beside its side line, smaller unless its way is selected', () => {
    const look = signLook({ above: true, road: 10 }, false)
    expect(look.anchor).toBe('bottom')
    expect(look.size).toBe(SIGN_SIZE)
    // half the road, the line's centre past its edge, half the line, the gap; in pixels of the image at its size
    expect(look.offset[1] * look.size).toBeCloseTo(-(5 + 0.5 + 1.5 + SIGN_GAP), 1)
    const below = signLook({ above: false, road: 10, prefix: 'sidewalk' }, true)
    expect(below.anchor).toBe('top')
    expect(below.size).toBe(SIGN_SIZE_SELECTED)
    expect(below.offset[1]).toBeCloseTo(5 + 0.5 + SIDEWALK_EXTRA + 1.5 + SIGN_GAP, 1)
    expect(signLook({}, false)).toEqual({ anchor: 'center', offset: [0, 0], size: SIGN_SIZE })
  })

  test('a sign turns with its line and is never upside down', () => {
    // east and west: upright; north and south: a quarter turn; north-east: an eighth turn back
    expect(signRotation(1, 0)).toBe(0)
    expect(signRotation(-1, 0)).toBe(0)
    expect(signRotation(0, 1)).toBe(90)
    expect(signRotation(0, -1)).toBe(90)
    expect(signRotation(1, 1)).toBe(-45)
  })

  test('a road side carries the road width as drawn, a path on its own does not', () => {
    const [side] = bikeWayFeatures(way({ highway: 'secondary', 'cycleway:right': 'track' }))
    expect(side?.properties).toMatchObject({ side: 'right', road: 10, roadLow: 7 })
    const [path] = bikeWayFeatures(way({ highway: 'cycleway', is_sidepath: 'yes' }))
    expect(path?.properties).not.toHaveProperty('road')
  })
})

describe('riding direction', () => {
  /** `side:dir` of each line of the way, `-` where it has no arrows */
  const dirs = (tags: Record<string, string>) =>
    bikeWayFeatures(way(tags))
      .filter((feature) => feature.properties.kind === 'infra')
      .map((feature) => {
        const p = feature.properties as { side: string; dir?: number }
        return `${p.side}:${p.dir ?? '-'}`
      })

  test('the way itself: with the line for oneway=yes, against it for -1, not tagged when nothing says', () => {
    const cycleway = { highway: 'cycleway', traffic_sign: 'DE:237' }
    expect(dirs({ ...cycleway, oneway: 'yes' })).toEqual(['self:1'])
    // TILDA gives oneway=yes for -1 too: the tag decides
    expect(dirs({ ...cycleway, oneway: '-1' })).toEqual(['self:-1'])
    // nothing tagged: TILDA assumes both ways, but a cycleway should say how it is ridden (ADR 0017)
    expect(dirs(cycleway)).toEqual(['self:0'])
    expect(dirs({ ...cycleway, oneway: 'no' })).toEqual(['self:2'])
    const path = { highway: 'path', bicycle: 'designated', foot: 'designated', segregated: 'no' }
    expect(dirs(path)).toEqual(['self:0'])
    // a bicycle road is a road: two-way unless tagged
    expect(dirs({ highway: 'residential', bicycle_road: 'yes' })).toEqual(['self:2'])
    expect(dirs({ ...path, oneway: 'no', 'oneway:bicycle': '-1' })).toEqual(['self:-1'])
    // cars one way against the line, bicycles both ways
    expect(
      dirs({ highway: 'residential', bicycle_road: 'yes', oneway: '-1', 'oneway:bicycle': 'no' }),
    ).toEqual(['self:2'])
    expect(dirs({ highway: 'residential', bicycle_road: 'yes', oneway: '-1' })).toEqual(['self:-1'])
  })

  test("road sides: TILDA's direction of the side, against the line where it says so", () => {
    const road = { highway: 'residential', 'cycleway:both': 'lane' }
    // a two-way road: the left side runs against the line (right-hand traffic)
    expect(dirs(road)).toEqual(['left:-1', 'right:1'])
    expect(dirs({ ...road, oneway: 'yes' })).toEqual(['left:1', 'right:1'])
    expect(dirs({ ...road, oneway: '-1' })).toEqual(['left:-1', 'right:-1'])
    // a contraflow lane on the left of a one-way road
    expect(
      dirs({
        highway: 'residential',
        oneway: 'yes',
        'oneway:bicycle': 'no',
        'cycleway:left': 'lane',
        'cycleway:left:oneway': '-1',
        'cycleway:right': 'no',
      }),
    ).toEqual(['left:-1'])
    // a two-way track: both ways
    expect(
      dirs({
        highway: 'secondary',
        'cycleway:left': 'track',
        'cycleway:left:oneway': 'no',
        'cycleway:right': 'no',
      }),
    ).toEqual(['left:2'])
    // tracks without a tag: TILDA guesses one way, the lens asks for the tag (lanes keep TILDA's guess, above)
    expect(dirs({ highway: 'secondary', 'cycleway:both': 'track' })).toEqual(['left:0', 'right:0'])
  })
})

describe('collect', () => {
  const node = (id: string, loc: [number, number]): GraphEntity => ({ id, tags: {}, loc })
  const base = new Map<string, GraphEntity | undefined>([
    ['n1', node('n1', LINE[0]!)],
    ['n2', node('n2', LINE[1]!)],
    ['w1', { id: 'w1', tags: { highway: 'cycleway', is_sidepath: 'yes' }, nodes: ['n1', 'n2'] }],
    ['w2', { id: 'w2', tags: { highway: 'residential' }, nodes: ['n1', 'n2'] }],
  ])
  const graphOf = (local: Map<string, GraphEntity | undefined>): GraphLike => ({
    base: { entities: base },
    local: { entities: local },
    hasEntity: (id) => (local.has(id) ? local.get(id) : base.get(id)),
    parentWays: (entity) =>
      [...base.values()].filter((e): e is GraphEntity => !!e?.nodes?.includes(entity.id)),
  })

  test('the loaded ways, then an edit that tags the road: only the edited way is built again', () => {
    const first = bikeCollection(graphOf(new Map()))
    expect(first.features.map((f) => f.properties?.category)).toEqual(['cycleway_adjoining'])
    expect(bikeCollection(graphOf(new Map()))).toBe(first)
    const edited = new Map<string, GraphEntity | undefined>([
      [
        'w2',
        { id: 'w2', tags: { highway: 'residential', bicycle_road: 'yes' }, nodes: ['n1', 'n2'] },
      ],
    ])
    const second = bikeCollection(graphOf(edited))
    const categories = second.features.map((f) => String(f.properties?.category))
    expect(categories.sort((a, b) => a.localeCompare(b))).toEqual([
      'bicycleRoad',
      'cycleway_adjoining',
    ])
  })
})

describe('the halo of a road with sides', () => {
  test("reaches past the side lines: a lane 2 px, a sidewalk where bicycles ride 5.5 px, else the road's own", () => {
    expect(sideReach({ highway: 'secondary', 'cycleway:right': 'lane' })).toBe(2)
    expect(sideReach({ highway: 'secondary', cycleway: 'track' })).toBe(2)
    expect(sideReach({ highway: 'secondary', 'sidewalk:right:bicycle': 'yes' })).toBe(5.5)
    expect(sideReach({ highway: 'secondary', 'cycleway:both': 'no' })).toBeUndefined()
    expect(sideReach({ highway: 'secondary', 'cycleway:right:width': '2' })).toBeUndefined()
    expect(sideReach({ highway: 'cycleway' })).toBeUndefined()
  })
})

describe('layers', () => {
  test('ids are unique and every layer reads the feature colour or a fixed one', () => {
    const ids = BIKE_LAYERS.map((layer) => layer.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('a side sits at the edge of the road as drawn: right positive, left negative, a sidewalk further out', () => {
    expect(sideOffset(1)).toEqual([
      'step',
      ['zoom'],
      ['*', 1, ['+', ['/', ['coalesce', ['get', 'roadLow'], 10], 2], 0]],
      16,
      ['*', 1, ['+', ['/', ['coalesce', ['get', 'road'], 10], 2], 0.5]],
    ])
    expect(sideOffset(-1, 3.5)[4]).toEqual([
      '*',
      -1,
      ['+', ['/', ['coalesce', ['get', 'road'], 10], 2], 4],
    ])
  })

  test('each part has its riding direction, on its own offset: the rest glyphs of the renderer', () => {
    const arrows = BIKE_LAYERS.filter((layer) => layer.id.endsWith('-arrows'))
    // the way itself has the renderer's glyphs; only the road sides carry their own
    expect(arrows.map((layer) => layer.id)).toEqual([
      'bike-left-cycleway-arrows',
      'bike-left-sidewalk-arrows',
      'bike-right-cycleway-arrows',
      'bike-right-sidewalk-arrows',
    ])
    const pattern = arrows.find((layer) => layer.id === 'bike-left-cycleway-arrows')!.paint![
      'line-pattern'
    ]
    expect(pattern).toEqual([
      'match', ['get', 'dir'],
      -1, 'maid-line-glyph-against',
      2, 'maid-line-glyph-both',
      0, 'maid-line-glyph-missing',
      'maid-line-glyph-with',
    ]) // prettier-ignore
  })

  test('only a centre line has the white casing', () => {
    const casings = BIKE_LAYERS.filter((layer) => layer.id.endsWith('-casing')).map((l) => l.id)
    expect(casings).toEqual(['bike-self-casing'])
  })
})

describe('lens', () => {
  test('the chosen legend: each group, then the shapes; the lens keeps the highways', () => {
    const entries = bikeInfrastructureLens.legend?.entries ?? []
    expect(entries).toHaveLength(GROUPS.length + 5)
    expect(entries.filter((entry) => entry.road).map((entry) => entry.color)).toEqual([
      '#0098f0',
      '#174ed9',
    ])
    expect(entries.some((entry) => entry.kerbs)).toBe(true)
    expect(bikeInfrastructureLens.rules.slice(0, 2)).toEqual([
      { match: { building: true }, opacity: 1 },
      { match: { highway: true }, opacity: 1 },
    ])
  })

  test('street areas (area:highway) get a grey outline and a light fill, the same for every kind', () => {
    const look = (tags: Record<string, string>) => lensStyle(bikeInfrastructureLens, tags, 'area')
    const grey = { color: 'rgb(130, 130, 130)', fillOpacity: 0.2 }
    expect(look({ 'area:highway': 'primary', junction: 'yes' })).toEqual(grey)
    expect(look({ 'area:highway': 'footway' })).toEqual(grey)
    expect(look({ 'area:highway': 'traffic_island' })).toEqual(grey)
    // not dimmed like the rest
    expect(look({ landuse: 'grass' })).toEqual({ opacity: 0.25 })
  })

  test('drawn with its own lens only, hidden in Maid standard and under another', () => {
    expect(showsBikeInfra(null)).toBe(false)
    expect(showsBikeInfra('bike-infrastructure')).toBe(true)
    expect(showsBikeInfra('surface')).toBe(false)
    let active: string | null = 'surface'
    const listeners = new Set<() => void>()
    const stop = connectBikeInfra({
      getActiveId: () => active,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    })
    expect(bikeInfraShown()).toBe(false)
    active = 'bike-infrastructure'
    for (const listener of listeners) listener()
    expect(bikeInfraShown()).toBe(true)
    active = null
    for (const listener of listeners) listener()
    expect(bikeInfraShown()).toBe(false)
    active = 'bike-infrastructure'
    for (const listener of listeners) listener()
    expect(bikeInfraShown()).toBe(true)
    stop()
    expect(bikeInfraShown()).toBe(false)
  })
})

describe('presets', () => {
  test.each(BIKE_PRESET_LIST.map((preset) => [preset.id, preset] as const))(
    '%s: its tags give its TILDA category',
    (_, preset) => {
      const categories = processBikelanes({ ...preset.tags }).map((result) => result.category)
      expect(categories).toEqual([preset.category])
    },
  )

  const presets = createPresets(
    withChanges(defaultPresetData, bikePresetChanges(defaultPresetData)),
  )

  test.each(BIKE_PRESET_LIST.map((preset) => [preset.id, preset] as const))(
    '%s: is the preset its tags match, with a name and the fields of its iD preset',
    (_, preset) => {
      const geometry = preset.geometry?.[0] ?? 'line'
      const matched = presets.match(preset.tags, geometry)
      expect(matched.id).toBe(presetId(preset))
      expect(matched.name.length).toBeGreaterThan(3)
      const fieldIds = presets.fieldsFor(matched, preset.tags, geometry).map((field) => field.id)
      expect(fieldIds).toContain('surface')
      if (preset.sidepathField) expect(fieldIds).toContain(SIDEPATH_FIELD)
    },
  )

  test('the report: a sidewalk with bicycle=yes and its sign is "Sidewalk, bicycles allowed"', () => {
    const tags = {
      highway: 'footway',
      footway: 'sidewalk',
      bicycle: 'yes',
      traffic_sign: 'DE:239,1022-10',
    }
    expect(presets.match(tags, 'line').id).toBe('bicycle-infrastructure/footway/sidewalk')
  })
})

describe('the kind of lane on a road side', () => {
  const presets = createPresets(
    withChanges(defaultPresetData, bikePresetChanges(defaultPresetData)),
  )

  test('every road that offers the cycleway field offers the kind of lane, right after it', () => {
    const tags = { highway: 'secondary', 'cycleway:right': 'lane' }
    const road = presets.match(tags, 'line')
    const offered = presets.moreFieldsFor(road, tags, 'line').map((field) => field.id)
    expect(offered).toContain(LANE_KIND_FIELD)
    const more = presets.fieldsFor(road, tags, 'line').map((field) => field.id)
    expect(more).toContain('cycleway')
  })

  test('its keys are the sides of cycleway:<side>:lane, with the kinds TILDA tells apart', () => {
    const tags = { highway: 'residential', 'cycleway:right:lane': 'advisory' }
    const field = presets
      .fieldsFor(presets.match(tags, 'line'), tags, 'line')
      .find((item) => item.id === LANE_KIND_FIELD)
    expect(field?.type).toBe('directionalCombo')
    expect(field?.key).toBe('cycleway:both:lane')
    expect(field?.options.map((option) => option.value)).toEqual([
      'exclusive',
      'advisory',
      'pictogram',
    ])
  })
})

describe('the widths of the parts of a segregated foot and cycle path', () => {
  const presets = createPresets(
    withChanges(defaultPresetData, bikePresetChanges(defaultPresetData)),
  )
  const widthFields = (tags: Record<string, string>) =>
    presets
      .fieldsFor(presets.match(tags, 'line'), tags, 'line')
      .map((field) => field.id)
      .filter((id) => id === 'width' || (PART_WIDTH_FIELDS as readonly string[]).includes(id))
  const PATH = { highway: 'path', bicycle: 'designated', foot: 'designated' }

  test('segregated: right below the width of the whole way, iD preset and bike preset alike', () => {
    expect(widthFields({ ...PATH, segregated: 'yes' })).toEqual(['width', ...PART_WIDTH_FIELDS])
    expect(widthFields({ ...PATH, segregated: 'yes', is_sidepath: 'yes' })).toEqual([
      'width',
      ...PART_WIDTH_FIELDS,
    ])
    expect(widthFields({ highway: 'cycleway', foot: 'designated', segregated: 'yes' })).toEqual([
      'width',
      ...PART_WIDTH_FIELDS,
    ])
  })

  test('not segregated, or no foot and cycle path: only the width', () => {
    expect(widthFields({ ...PATH, segregated: 'no' })).toEqual(['width'])
    expect(widthFields(PATH)).toEqual(['width'])
    expect(widthFields({ highway: 'cycleway' })).toEqual(['width'])
    expect(widthFields({ highway: 'footway' })).toEqual(['width'])
  })

  test('a part width tagged on a way that is not segregated still shows, under the width', () => {
    expect(widthFields({ ...PATH, segregated: 'no', 'cycleway:width': '2' })).toEqual([
      'width',
      'bike_cycleway_width',
    ])
    const cycleway = { highway: 'cycleway', 'footway:width': '1.5' }
    expect(widthFields(cycleway)).toContain('bike_footway_width')
    expect(
      widthFields({ highway: 'cycleway', is_sidepath: 'yes', 'cycleway:width': '2' }),
    ).toContain('bike_cycleway_width')
  })

  test('a part width tagged already shows its field', () => {
    expect(widthFields({ ...PATH, 'cycleway:width': '2' })).toEqual([
      'width',
      'bike_cycleway_width',
    ])
  })
})

describe('the sidepath field follows the language', () => {
  afterEach(() => setLocale('en'))

  test('its label and options are read when withChanges runs', () => {
    const labelAndOptions = () => {
      const made = createPresets(
        withChanges(defaultPresetData, bikePresetChanges(defaultPresetData)),
      )
      const tags = { highway: 'cycleway', is_sidepath: 'yes' }
      const field = made
        .fieldsFor(made.match(tags, 'line'), tags, 'line')
        .find((item) => item.id === SIDEPATH_FIELD)
      return [field?.label, field?.options.map((option) => option.label)]
    }
    expect(labelAndOptions()).toEqual([
      'Runs along a road',
      ['Yes, along a road', 'No, on its own'],
    ])
    setLocale('de')
    expect(labelAndOptions()).toEqual([
      'Verläuft entlang einer Straße',
      ['Ja, entlang einer Straße', 'Nein, eigenständig'],
    ])
  })
})
