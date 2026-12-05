import { describe, expect, test } from 'bun:test'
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
    [{ highway: 'residential', traffic_sign: 'DE:274.1' }, '30', ['sign']],
    [{ highway: 'residential', traffic_sign: 'DE:274.1-20' }, '20', ['sign']],
    [{ highway: 'residential', traffic_sign: 'DE:274.1[10]' }, '10', ['sign']],
  ])('a tempo zone from %o', (tags, speed, schemes) => {
    const signals = zoneSignals(tags)
    expect(signals.speed).toBe(speed)
    expect(signals.speedSource).toBe('tag')
    expect(signals.schemes).toEqual(schemes as never)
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
function graphOf(ways: { id: string; nodes: string[]; tags: Record<string, string> }[]): GraphLike {
  const entities = new Map<string, GraphEntity>()
  for (const way of ways) {
    entities.set(way.id, way)
    for (const node of way.nodes)
      entities.set(node, { id: node, tags: {}, loc: [Number(node.slice(1)) || 0, 0] })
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

  test('a sign, another maxspeed or a check date make a would-be gap "outside"', () => {
    for (const [tags, reason] of [
      [{ highway: 'residential', maxspeed: '50', 'maxspeed:type': 'sign' }, 'sign'],
      [{ highway: 'residential', maxspeed: '50' }, 'maxspeed'],
      [{ highway: 'residential', 'check_date:maxspeed': '2026-11-01' }, 'checked'],
    ] as const) {
      const graph = graphOf([
        { id: 'w1', nodes: ['n1', 'n2'], tags: zone30 },
        { id: 'w2', nodes: ['n2', 'n3'], tags },
        { id: 'w3', nodes: ['n3', 'n4'], tags: zone30 },
      ])
      expect(analyse(graph).byWay.get('w2')!.segments[0]).toMatchObject({ role: 'outside', reason })
    }
  })

  test('a street with maxspeed 30 between zone streets is a gap, next to one a candidate, alone assumed', () => {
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
    expect(analyse(alone).byWay.get('w2')!.segments[0]!.role).toBe('assumed')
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
  const today = '2026-12-05'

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
    const [hint] = hintsOf(result, today, scheme)
    expect(hint).toMatchObject({ kind: 'gap', zone: 'speed:30' })
    expect(hint!.fixes.map((fix) => fix.set)).toEqual([
      { maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
      { 'maxspeed:type': 'sign' },
      { 'check_date:maxspeed': today },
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
    const hints = hintsOf(analyse(graph).byWay.get('w3')!, today)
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
    expect(hintsOf(analyse(graph).byWay.get('w1')!, today)).toEqual([
      { kind: 'maxspeed-conflict', speed: '30', maxspeed: 50, fixes: [] },
    ])
  })

  test('the tags that join a zone', () => {
    expect(joinTags('speed:20', 'type')).toEqual({ maxspeed: '20', 'maxspeed:type': 'DE:zone20' })
    expect(joinTags('bicycle')).toEqual({ 'source:maxspeed': 'DE:bicycle_zone' })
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
