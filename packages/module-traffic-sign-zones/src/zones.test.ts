import { describe, expect, test } from 'bun:test'
import { AREA_LAYERS } from './areas.ts'
import { blocksOf, edgesOf, segmentDistance } from './blocks.ts'
import { zoneStreetsFilter } from './filters.ts'
import { applyFix, hintsOf, joinTags, majorityScheme, wayRole } from './hints.ts'
import { analyse, neighbourComponent, type GraphEntity, type GraphLike } from './network.ts'
import {
  hasZoneClass,
  isPublicService,
  isRoad,
  signNumber,
  zoneKeys,
  zoneSignals,
} from './signals.ts'

describe('zoneSignals: the rules of TILDA zone_signals.lua', () => {
  test.each([
    [{ highway: 'residential', 'maxspeed:type': 'DE:zone30' }, '30', ['type']],
    [{ highway: 'residential', 'zone:maxspeed': 'DE:20' }, '20', ['zone']],
    [{ highway: 'residential', 'zone:maxspeed': '10' }, '10', ['zone']],
    [{ highway: 'residential', 'source:maxspeed': 'DE:zone30' }, '30', ['source']],
    [{ highway: 'residential', 'source:maxspeed': 'DE:zone:20' }, '20', ['source']],
    // both keys count the same, in every spelling (Tobias, 2026-12-15)
    [{ highway: 'residential', 'maxspeed:type': 'DE:zone:30' }, '30', ['type']],
    [{ highway: 'residential', 'source:maxspeed': 'de:zone30' }, '30', ['source']],
    [{ highway: 'residential', 'zone:maxspeed': 'DE:zone30' }, '30', ['zone']],
    [{ highway: 'residential', maxspeed: '20', 'source:maxspeed': 'DE:zone' }, '20', ['source']],
    [
      { highway: 'residential', 'maxspeed:type': 'DE:zone30', 'source:maxspeed': 'DE:zone:30' },
      '30',
      ['type', 'source'],
    ],
    [{ highway: 'residential', traffic_sign: 'DE:274.1' }, '30', ['sign']],
    [{ highway: 'residential', traffic_sign: 'DE:274.1-20' }, '20', ['sign']],
    [{ highway: 'residential', traffic_sign: 'DE:274.1[10]' }, '10', ['sign']],
  ])('a tempo zone from %o', (tags, speed, schemes) => {
    const signals = zoneSignals(tags)
    expect(signals.speed).toBe(speed)
    expect(signals.speedSource).toBe('tag')
    expect(signals.schemes).toEqual(schemes as never)
  })

  test('a bicycle zone from either key; a free-text source and DE:zone without a speed are none', () => {
    for (const key of ['maxspeed:type', 'source:maxspeed'])
      expect(zoneSignals({ highway: 'residential', [key]: 'DE:bicycle_zone' }).bicycle).toBe(true)
    expect(zoneKeys(zoneSignals({ highway: 'residential', 'source:maxspeed': 'survey' }))).toEqual(
      [],
    )
    expect(zoneKeys(zoneSignals({ highway: 'residential', 'source:maxspeed': 'DE:zone' }))).toEqual(
      [],
    )
    expect(zoneKeys(zoneSignals({ highway: 'residential', 'maxspeed:type': 'DE:zone50' }))).toEqual(
      [],
    )
  })

  test('maxspeed:type wins over zone:maxspeed, and both schemes are listed', () => {
    const signals = zoneSignals({ 'maxspeed:type': 'DE:zone20', 'zone:maxspeed': 'DE:30' })
    expect(signals.speed).toBe('20')
    expect(signals.schemes).toEqual(['type', 'zone'])
  })

  test('a bicycle zone from source:maxspeed or the sign 244.3', () => {
    expect(zoneSignals({ 'source:maxspeed': 'DE:bicycle_zone' }).bicycle).toBe(true)
    expect(zoneSignals({ traffic_sign: 'DE:244.3' }).bicycle).toBe(true)
    expect(zoneSignals({ traffic_sign: 'DE:244.1' }).bicycle).toBe(false)
  })

  test('living street, pedestrian zone and their signs; 325.2 ends a living street', () => {
    expect(zoneSignals({ highway: 'living_street' }).living).toBe(true)
    expect(zoneSignals({ highway: 'service', traffic_sign: 'DE:325.1' }).living).toBe(true)
    expect(zoneSignals({ highway: 'service', traffic_sign: 'DE:325.2' }).living).toBe(false)
    expect(zoneSignals({ highway: 'pedestrian' }).pedestrian).toBe(true)
    expect(zoneSignals({ traffic_sign: 'DE:242.1' }).pedestrian).toBe(true)
  })

  test('a parking zone from zone:parking, not from no or none, or from its sign', () => {
    expect(zoneSignals({ 'zone:parking': 'A' }).parking).toBe('A')
    expect(zoneSignals({ 'zone:parking': 'no' }).parking).toBeUndefined()
    expect(zoneSignals({ traffic_sign: 'DE:290.1' }).parking).toBe('yes')
  })

  test('assumed: a residential street with maxspeed 30 and no zone signal', () => {
    const signals = zoneSignals({ highway: 'residential', maxspeed: '30' })
    expect(signals.speed).toBe('30')
    expect(signals.speedSource).toBe('maxspeed')
    expect(zoneKeys(signals)).toEqual(['speed_assumed:30'])
  })

  test('not assumed: a primary road, maxspeed 50, or a speed a sign states', () => {
    expect(zoneSignals({ highway: 'primary', maxspeed: '30' }).speed).toBeUndefined()
    expect(zoneSignals({ highway: 'residential', maxspeed: '50' }).speed).toBeUndefined()
    const bySign = zoneSignals({ highway: 'residential', maxspeed: '30', 'maxspeed:type': 'sign' })
    expect(bySign.speed).toBeUndefined()
    expect(bySign.speedBySign).toBe(true)
  })

  test('traffic_sign:forward overrules traffic_sign', () => {
    const tags = { traffic_sign: 'DE:274.1', 'traffic_sign:forward': 'DE:244.3' }
    expect(zoneSignals(tags).bicycle).toBe(true)
  })

  test('sign numbers and classes', () => {
    expect(signNumber('DE:274.1-20')).toBe('274.1')
    expect(signNumber(' DE:325.2')).toBe('325.2')
    expect(hasZoneClass('DE:1020-30;DE:274.1', 'speed')).toBe(true)
    expect(hasZoneClass('DE:274', 'speed')).toBe(false)
  })
})

/** A small graph: ways from west to east along one line, each node at [x, 0] */
/** Nodes at `locs` (lon, lat), else on a line one degree apart (far from each other) */
function graphOf(
  ways: { id: string; nodes: string[]; tags: Record<string, string> }[],
  locs: Record<string, [number, number]> = {},
): GraphLike {
  const entities = new Map<string, GraphEntity>()
  for (const way of ways) {
    entities.set(way.id, way)
    for (const node of way.nodes)
      entities.set(node, {
        id: node,
        tags: {},
        loc: locs[node] ?? [Number(node.slice(1)) || 0, 0],
      })
  }
  return {
    base: { entities },
    local: { entities: new Map() },
    hasEntity: (id) => entities.get(id),
  }
}

const zone30 = { highway: 'residential', maxspeed: '30', 'zone:maxspeed': 'DE:30' }

describe('analyse: roles on the road network', () => {
  test('a residential street between two streets of a zone without a zone tag is a gap', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'residential' } },
      { id: 'w3', nodes: ['n3', 'n4'], tags: zone30 },
    ])
    const { byWay } = analyse(graph)
    expect(byWay.get('w1')!.segments[0]!.role).toBe('speed')
    expect(byWay.get('w2')!.segments[0]).toMatchObject({ role: 'gap', zone: 'speed:30' })
  })

  test('touching a zone at one end only is no gap', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'residential' } },
    ])
    expect(analyse(graph).byWay.get('w2')!.segments[0]!.role).toBeUndefined()
  })

  test('a way is cut at junctions: only the part between the zone streets is a gap', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3', 'n4'], tags: { highway: 'residential' } },
      { id: 'w3', nodes: ['n3', 'n9'], tags: zone30 },
    ])
    const segments = analyse(graph).byWay.get('w2')!.segments
    expect(segments.map((s) => s.nodes)).toEqual([
      ['n2', 'n3'],
      ['n3', 'n4'],
    ])
    expect(segments.map((s) => s.role)).toEqual(['gap', undefined])
  })

  test('a sign or another maxspeed make a would-be gap "outside"; a check date does not', () => {
    for (const [tags, reason] of [
      [{ highway: 'residential', maxspeed: '50', 'maxspeed:type': 'sign' }, 'sign'],
      [{ highway: 'residential', maxspeed: '50' }, 'maxspeed'],
      [{ highway: 'residential', maxspeed: '30', 'source:maxspeed': 'sign' }, 'sign'],
    ] as const) {
      const graph = graphOf([
        { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
        { id: 'w2', nodes: ['n2', 'n3'], tags },
        { id: 'w3', nodes: ['n3', 'n4'], tags: zone30 },
      ])
      expect(analyse(graph).byWay.get('w2')!.segments[0]).toMatchObject({ role: 'outside', reason })
    }
  })

  test('a street with maxspeed 30 between zone streets is a gap, next to one a candidate, alone a speed limit', () => {
    const assumed = { highway: 'residential', maxspeed: '30' }
    const between = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: assumed },
      { id: 'w3', nodes: ['n3', 'n4'], tags: zone30 },
    ])
    expect(analyse(between).byWay.get('w2')!.segments[0]!.role).toBe('gap')
    const next = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: assumed },
    ])
    expect(analyse(next).byWay.get('w2')!.segments[0]).toMatchObject({
      role: 'candidate',
      zone: 'speed:30',
    })
    const alone = graphOf([{ id: 'w2', nodes: ['n2', 'n3'], tags: assumed }])
    const result = analyse(alone).byWay.get('w2')!
    expect(result.segments[0]!.role).toBeUndefined()
    expect(hintsOf(result).map((hint) => hint.kind)).toEqual(['limit'])
  })

  // a block of about 70 × 55 m at 13.36 / 52.6
  const block = {
    n1: [13.36, 52.6],
    n2: [13.361, 52.6],
    n3: [13.361, 52.6005],
    n4: [13.36, 52.6005],
  } satisfies Record<string, [number, number]>
  const ring = (tags: Record<string, string>[]) =>
    ['n1', 'n2', 'n3', 'n4'].map((node, i, all) => ({
      id: `w${i + 1}`,
      nodes: [node, all[(i + 1) % 4]!],
      tags: tags[i]!,
    }))
  const assumed30 = { highway: 'residential', maxspeed: '30' }

  test('streets with maxspeed 30 around a whole block are an assumed zone', () => {
    const { byWay } = analyse(graphOf(ring([assumed30, assumed30, assumed30, assumed30]), block))
    for (const id of ['w1', 'w2', 'w3', 'w4']) expect(wayRole(byWay.get(id)!)).toBe('assumed')
  })

  test('below 90 % of the block border they are no zone, and a sign takes a street out', () => {
    const primary = { highway: 'primary', maxspeed: '50' }
    const three = analyse(graphOf(ring([assumed30, assumed30, assumed30, primary]), block))
    expect(wayRole(three.byWay.get('w1')!)).toBeUndefined()
    const signed = { ...assumed30, 'maxspeed:type': 'sign' }
    const withSign = analyse(graphOf(ring([assumed30, assumed30, assumed30, signed]), block))
    expect(wayRole(withSign.byWay.get('w1')!)).toBeUndefined()
    expect(withSign.byWay.get('w4')!.signals.speed).toBeUndefined()
  })

  test('a part without a whole block within 50 m of a zone of its speed is a candidate, farther away none', () => {
    const locs = (gap: number): Record<string, [number, number]> => ({
      n1: [13.36, 52.6],
      n2: [13.361, 52.6],
      n3: [13.36, 52.6 + gap],
      n4: [13.361, 52.6 + gap],
    })
    const ways = [
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n3', 'n4'], tags: assumed30 },
    ]
    // 0.0004° of latitude is about 44 m, 0.002° about 220 m
    expect(analyse(graphOf(ways, locs(0.0004))).byWay.get('w2')!.segments[0]).toMatchObject({
      role: 'candidate',
      zone: 'speed:30',
    })
    expect(wayRole(analyse(graphOf(ways, locs(0.002))).byWay.get('w2')!)).toBeUndefined()
    // an assumed zone with a whole block counts as a zone for a candidate too
    const nearBlock = graphOf(
      [
        ...ring([assumed30, assumed30, assumed30, assumed30]),
        { id: 'w5', nodes: ['n5', 'n6'], tags: assumed30 },
      ],
      { ...block, n5: [13.36, 52.6009], n6: [13.361, 52.6009] },
    )
    expect(wayRole(analyse(nearBlock).byWay.get('w5')!)).toBe('candidate')
  })

  test('a living street inside a tempo 30 zone is its own zone, not a gap; a primary road plays no part', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'living_street' } },
      { id: 'w3', nodes: ['n3', 'n4'], tags: zone30 },
      { id: 'w4', nodes: ['n4', 'n5'], tags: { highway: 'primary', maxspeed: '50' } },
    ])
    const { byWay } = analyse(graph)
    expect(byWay.get('w2')!.segments[0]!.role).toBe('living')
    expect(byWay.get('w4')!.segments[0]!.role).toBeUndefined()
  })

  test('parking zone, bicycle zone and pedestrian zone', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: { highway: 'residential', 'zone:parking': 'A' } },
      { id: 'w2', nodes: ['n3', 'n4'], tags: { highway: 'residential', traffic_sign: 'DE:244.3' } },
      { id: 'w3', nodes: ['n5', 'n6'], tags: { highway: 'pedestrian' } },
    ])
    const { byWay } = analyse(graph)
    expect(byWay.get('w1')!.segments[0]!.role).toBe('parking')
    expect(byWay.get('w2')!.segments[0]!.role).toBe('bicycle')
    expect(byWay.get('w3')!.segments[0]!.role).toBe('pedestrian')
  })

  test('the connected ways of a zone are one component that counts its schemes (Rixdorf)', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: zone30 },
      {
        id: 'w3',
        nodes: ['n3', 'n4'],
        tags: { highway: 'residential', maxspeed: '30', 'maxspeed:type': 'DE:zone30' },
      },
      { id: 'w4', nodes: ['n8', 'n9'], tags: zone30 },
    ])
    const { byWay } = analyse(graph)
    const component = byWay.get('w3')!.component!
    expect(component).toBe(byWay.get('w1')!.component!)
    expect(component).toMatchObject({ zone: 'speed:30', ways: 3, schemes: { zone: 2, type: 1 } })
    expect(byWay.get('w4')!.component).not.toBe(component)
  })
})

describe('hints', () => {
  test('a gap asks to join the zone in the scheme of its neighbours, or to say it is not part of it', () => {
    const graph = graphOf([
      {
        id: 'w1',
        nodes: ['n1', 'n2'],
        tags: { highway: 'residential', maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
      },
      { id: 'w2', nodes: ['n2', 'n3'], tags: { highway: 'residential' } },
      {
        id: 'w3',
        nodes: ['n3', 'n4'],
        tags: { highway: 'residential', maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
      },
    ])
    const analysis = analyse(graph)
    const result = analysis.byWay.get('w2')!
    expect(wayRole(result)).toBe('gap')
    const scheme = (zone: string) =>
      majorityScheme(neighbourComponent(analysis, 'w2', ['n2', 'n3'], zone)?.schemes ?? {}).scheme
    const [hint] = hintsOf(result, scheme)
    expect(hint).toMatchObject({ kind: 'gap', zone: 'speed:30' })
    expect(hint!.fixes.map((fix) => fix.set)).toEqual([
      { maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
      { 'maxspeed:type': 'sign' },
    ])
  })

  test('a way of the zone in another scheme than most of it gets the majority scheme added', () => {
    const graph = graphOf([
      { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
      { id: 'w2', nodes: ['n2', 'n3'], tags: zone30 },
      {
        id: 'w3',
        nodes: ['n3', 'n4'],
        tags: { highway: 'residential', 'maxspeed:type': 'DE:zone30' },
      },
    ])
    const hints = hintsOf(analyse(graph).byWay.get('w3')!)
    expect(hints.map((hint) => hint.kind)).toEqual(['maxspeed-missing', 'scheme'])
    expect(hints[1]).toMatchObject({ scheme: 'zone', count: 2, ways: 3 })
    expect(applyFix({ highway: 'residential' }, hints[1]!.fixes[0]!)).toEqual({
      highway: 'residential',
      'zone:maxspeed': 'DE:30',
    })
  })

  test('a zone tag with another maxspeed is a conflict, without a fix', () => {
    const graph = graphOf([
      {
        id: 'w1',
        nodes: ['n1', 'n2'],
        tags: { highway: 'residential', maxspeed: '50', 'zone:maxspeed': 'DE:30' },
      },
    ])
    expect(hintsOf(analyse(graph).byWay.get('w1')!)).toEqual([
      { kind: 'maxspeed-conflict', speed: '30', maxspeed: 50, fixes: [] },
    ])
  })

  test('without a majority the scheme is maxspeed:type, the key the speed limit field writes', () => {
    expect(majorityScheme({}).scheme).toBe('type')
    expect(majorityScheme({ zone: 2, type: 2, source: 2 }).scheme).toBe('type')
    expect(majorityScheme({ zone: 3, type: 2 }).scheme).toBe('zone')
    expect(joinTags('speed:30')).toEqual({ maxspeed: '30', 'maxspeed:type': 'DE:zone30' })
  })

  test('a fix with maxspeed:type takes an opposite kind of limit out of source:maxspeed, nothing else', () => {
    const fix = { kind: 'join' as const, set: joinTags('speed:30')! }
    expect(applyFix({ 'source:maxspeed': 'DE:urban' }, fix)).not.toHaveProperty('source:maxspeed')
    for (const source of ['survey', 'DE:zone:30'])
      expect(applyFix({ 'source:maxspeed': source }, fix)).toMatchObject({
        'source:maxspeed': source,
      })
  })

  test('the tags that join a zone', () => {
    expect(joinTags('speed:20', 'type')).toEqual({ maxspeed: '20', 'maxspeed:type': 'DE:zone20' })
    expect(joinTags('bicycle')).toEqual({ maxspeed: '30', 'maxspeed:type': 'DE:bicycle_zone' })
    expect(joinTags('parking:yes')).toBeUndefined()
  })
})

describe('public service roads', () => {
  test('a service road the public drives on belongs to the road network; driveways and private ones do not', () => {
    expect(isPublicService({ highway: 'service' })).toBe(true)
    expect(isPublicService({ highway: 'service', service: 'alley' })).toBe(true)
    expect(isPublicService({ highway: 'service', service: 'driveway' })).toBe(false)
    expect(isPublicService({ highway: 'service', service: 'parking_aisle' })).toBe(false)
    expect(isPublicService({ highway: 'service', access: 'private' })).toBe(false)
    expect(isPublicService({ highway: 'service', access: 'private', motor_vehicle: 'yes' })).toBe(
      true,
    )
    expect(isRoad({ highway: 'service' })).toBe(true)
    expect(isRoad({ highway: 'service', service: 'driveway' })).toBe(false)
  })

  test('a public service road with only maxspeed=30 is assumed in a zone', () => {
    expect(zoneKeys(zoneSignals({ highway: 'service', maxspeed: '30' }))).toEqual([
      'speed_assumed:30',
    ])
  })

  test('the zone streets filter takes public service roads, not driveways', () => {
    const match = zoneStreetsFilter.match as (
      tags: Record<string, string>,
      geometry: 'line',
    ) => boolean
    expect(match({ highway: 'service' }, 'line')).toBe(true)
    expect(match({ highway: 'residential' }, 'line')).toBe(true)
    expect(match({ highway: 'service', service: 'driveway' }, 'line')).toBe(false)
    expect(match({ highway: 'primary' }, 'line')).toBe(false)
  })
})

describe('blocks', () => {
  const at = (node: string) =>
    (
      { a: [0, 0], b: [100, 0], c: [100, 50], d: [0, 50], e: [150, 0] } as Record<
        string,
        [number, number]
      >
    )[node]
  test('a ring of streets is one block; a dead end adds nothing', () => {
    const edges = edgesOf([
      { id: 'w1', nodes: ['a', 'b', 'c', 'd', 'a'] },
      { id: 'w2', nodes: ['b', 'e'] },
    ])
    const blocks = blocksOf(edges, at)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]!.area).toBeCloseTo(5000)
    expect(blocks[0]!.perimeter).toBeCloseTo(300)
  })

  test('the distance between two segments', () => {
    expect(segmentDistance([0, 0], [10, 0], [0, 5], [10, 5])).toBeCloseTo(5)
    expect(segmentDistance([0, 0], [10, 10], [0, 10], [10, 0])).toBe(0)
  })
})

describe('TILDA areas', () => {
  test('one layer per kind of the archive, all on its layer "default"', () => {
    expect(AREA_LAYERS.every((layer) => layer['source-layer'] === 'trafficSignZones')).toBe(true)
    const kinds = new Set(
      JSON.stringify(AREA_LAYERS.map((layer) => layer.filter)).match(/"(zone|gap|candidate)"/g),
    )
    expect([...kinds].sort()).toEqual(['"candidate"', '"gap"', '"zone"'])
    expect(new Set(AREA_LAYERS.map((layer) => layer.id)).size).toBe(AREA_LAYERS.length)
  })
})
