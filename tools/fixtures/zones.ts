/**
 * The made-up scene `zones`: one row per case of the traffic sign zone rules (module-traffic-sign-zones), so each role
 * and each hint of Maid Zones can be seen and tested. A row is three ways from west to east, `<case> west`, the case
 * way and `<case> east`; the context ways are only there where the case needs neighbours (a gap between two streets of
 * a zone, a candidate next to one). Each case way has `name` = its case id and its expected role in `note`.
 *
 * Also: a primary road (maxspeed 50, read-only under the zone filters) along the west edge, not connected; a footway
 * (hidden) and a building (read-only); a zone sign 274.1 as a point on the zone 30 street.
 *
 * Not OSM data: written here, so it needs no extract and no person (core rule 1 is about OSM infrastructure).
 *
 * Usage: bun run fixtures-zones   (writes fixtures/zones.json.gz and fixtures/zones.meta.json)
 */
import { join } from 'node:path'
import { wayRole } from '../../packages/module-traffic-sign-zones/src/hints.ts'
import { analyse, type GraphEntity } from '../../packages/module-traffic-sign-zones/src/network.ts'
import { getScene } from './scenes'

type Tags = Record<string, string>
type Element =
  | { type: 'node'; id: number; lat: number; lon: number; version: number; tags?: Tags }
  | { type: 'way'; id: number; nodes: number[]; version: number; tags: Tags }

const round = (value: number) => Math.round(value * 1e7) / 1e7

const residential = { highway: 'residential' }
const zone30 = { ...residential, maxspeed: '30', 'zone:maxspeed': 'DE:30' }

/** One case: the case way's tags and expected role, and the tags of its neighbours (none: no neighbour) */
export type ZoneCase = {
  id: string
  /** The role the analysis gives the case way; `none` when it has none */
  role: string
  tags: Tags
  west?: Tags
  east?: Tags
  /**
   * Where the case lies: a row of the first column (the default), or in the second column, more than 80 m from every
   * other case, as the rules of the assumed zones measure distances: `block` rings a block with three more ways of
   * the case's tags, `alone` is a single way, `near` lies 44 m from a street of a tempo 30 zone without touching it
   */
  place?: 'block' | 'alone' | 'near'
}

export const ZONE_CASES: ZoneCase[] = [
  {
    id: 'Z1',
    role: 'speed',
    tags: { ...residential, maxspeed: '30', 'maxspeed:type': 'DE:zone30' },
  },
  { id: 'Z2', role: 'speed', tags: zone30 },
  {
    id: 'Z3',
    role: 'speed',
    tags: { ...residential, maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
  },
  { id: 'Z4', role: 'speed', tags: { ...residential, traffic_sign: 'DE:274.1' } },
  {
    id: 'Z5',
    role: 'speed',
    tags: { ...residential, maxspeed: '20', traffic_sign: 'DE:274.1-20' },
  },
  { id: 'Z6', role: 'speed', tags: { ...residential, maxspeed: '50', 'zone:maxspeed': 'DE:30' } },
  {
    id: 'B1',
    role: 'bicycle',
    tags: { ...residential, maxspeed: '30', 'source:maxspeed': 'DE:bicycle_zone' },
  },
  { id: 'B2', role: 'bicycle', tags: { ...residential, traffic_sign: 'DE:244.3' } },
  { id: 'B3', role: 'bicycle', tags: { ...residential, 'maxspeed:type': 'DE:bicycle_zone' } },
  // DE:zone without a number: the speed is in maxspeed
  {
    id: 'Z7',
    role: 'speed',
    tags: { ...residential, maxspeed: '30', 'source:maxspeed': 'DE:zone' },
  },
  { id: 'L1', role: 'living', tags: { highway: 'living_street' } },
  { id: 'P1', role: 'pedestrian', tags: { highway: 'pedestrian' } },
  { id: 'K1', role: 'parking', tags: { ...residential, maxspeed: '50', 'zone:parking': 'A' } },
  { id: 'V1', role: 'assumed', tags: { ...residential, maxspeed: '30' }, place: 'block' },
  { id: 'V2', role: 'none', tags: { ...residential, maxspeed: '30' }, place: 'alone' },
  { id: 'C2', role: 'candidate', tags: { ...residential, maxspeed: '30' }, place: 'near' },
  { id: 'C1', role: 'candidate', tags: { ...residential, maxspeed: '30' }, west: zone30 },
  { id: 'G1', role: 'gap', tags: residential, west: zone30, east: zone30 },
  {
    id: 'G2',
    role: 'gap',
    tags: { ...residential, maxspeed: '30' },
    west: { ...residential, maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
    east: { ...residential, maxspeed: '30', 'source:maxspeed': 'DE:zone30' },
  },
  {
    id: 'O1',
    role: 'outside',
    tags: { ...residential, maxspeed: '50', 'maxspeed:type': 'sign' },
    west: zone30,
    east: zone30,
  },
  {
    id: 'O2',
    role: 'outside',
    // another maxspeed: not part of the zone (a check date says nothing any more)
    tags: { ...residential, maxspeed: '50', 'check_date:maxspeed': '2026-11-01' },
    west: zone30,
    east: zone30,
  },
  {
    // Rixdorf: one zone tagged three ways; the case way gets the hint to add the scheme most of the zone uses
    id: 'M1',
    role: 'speed',
    tags: { ...residential, maxspeed: '30', 'maxspeed:type': 'DE:zone30' },
    west: zone30,
    east: zone30,
  },
  { id: 'N1', role: 'none', tags: { ...residential, maxspeed: '50' } },
  // public service roads belong to the zone (Tobias, 2026-12-05); driveways do not
  { id: 'S1', role: 'speed', tags: { ...zone30, highway: 'service' } },
  { id: 'S2', role: 'gap', tags: { highway: 'service' }, west: zone30, east: zone30 },
  {
    id: 'S3',
    role: 'none',
    tags: { highway: 'service', service: 'driveway' },
    west: zone30,
    east: zone30,
  },
]

if (import.meta.main) {
  const scene = getScene('zones')
  const elements: Element[] = []
  let id = 2_100_000_000
  const node = (lon: number, lat: number, tags?: Tags) => {
    elements.push({
      type: 'node',
      id: ++id,
      lat: round(lat),
      lon: round(lon),
      version: 1,
      ...(tags ? { tags } : {}),
    })
    return id
  }
  const way = (nodes: number[], tags: Tags) => {
    elements.push({ type: 'way', id: ++id, nodes, version: 1, tags })
    return id
  }

  const [west, south, , north] = scene.bbox
  const x0 = west + 0.0015
  const length = 0.0011
  const rows = ZONE_CASES.filter((item) => item.place === undefined)
  const step = (north - south - 0.0006) / rows.length
  rows.forEach((item, row) => {
    const lat = north - 0.0003 - row * step
    // four nodes along the row, the case way in the middle; a slight bend in each way so it is not a plain line
    const xs = [0, 1, 2, 3].map((i) => x0 + i * length)
    const ids = xs.map((x) => node(x, lat))
    const bend = (a: number, b: number) => node((xs[a]! + xs[b]!) / 2, lat + step * 0.08)
    if (item.west) way([ids[0]!, bend(0, 1), ids[1]!], { ...item.west, name: `${item.id} west` })
    way([ids[1]!, bend(1, 2), ids[2]!], {
      ...item.tags,
      name: item.id,
      note: `expected role: ${item.role}`,
    })
    if (item.east) way([ids[2]!, bend(2, 3), ids[3]!], { ...item.east, name: `${item.id} east` })
  })

  // the second column, 100 m east of the first: the cases of the assumed zones, each more than 80 m from the others
  const x2 = x0 + 3 * length + 0.0015
  const caseWay = (item: ZoneCase, nodes: number[]) =>
    way(nodes, { ...item.tags, name: item.id, note: `expected role: ${item.role}` })
  const tops = { block: north - 0.0005, alone: north - 0.0022, near: north - 0.0034 }
  for (const item of ZONE_CASES) {
    if (item.place === undefined) continue
    const top = tops[item.place]
    if (item.place === 'block') {
      // about 75 × 60 m: the case way is the north side
      const ring = [
        node(x2, top),
        node(x2 + length, top),
        node(x2 + length, top - 0.00054),
        node(x2, top - 0.00054),
      ]
      caseWay(item, [ring[0]!, ring[1]!])
      for (const [a, b] of [
        [1, 2],
        [2, 3],
        [3, 0],
      ] as const)
        way([ring[a]!, ring[b]!], { ...item.tags, name: `${item.id} block` })
    } else if (item.place === 'alone') caseWay(item, [node(x2, top), node(x2 + length, top)])
    else {
      way([node(x2, top), node(x2 + length, top)], { ...zone30, name: `${item.id} zone` })
      caseWay(item, [node(x2, top - 0.0004), node(x2 + length, top - 0.0004)])
    }
  }

  // the zone sign at the start of Z2, as a point beside the road
  const z2 = rows.findIndex((item) => item.id === 'Z2')
  node(x0 + length + 0.00005, north - 0.0003 - z2 * step + 0.00004, { traffic_sign: 'DE:274.1' })

  // a primary road along the west edge (read-only), a footway (hidden) and a building (read-only)
  way([node(west + 0.0006, south + 0.0002), node(west + 0.0006, north - 0.0002)], {
    highway: 'primary',
    maxspeed: '50',
    name: 'Hauptstraße (made up)',
  })
  const east = x0 + 3 * length + 0.0006
  way([node(east, south + 0.0004), node(east, north - 0.0004)], { highway: 'footway' })
  const b = [
    node(east + 0.0004, north - 0.0012),
    node(east + 0.001, north - 0.0012),
    node(east + 0.001, north - 0.0017),
    node(east + 0.0004, north - 0.0017),
  ]
  way([...b, b[0]!], { building: 'house' })

  // every case gives its role, or the script fails before it writes anything
  const entities = new Map<string, GraphEntity>()
  for (const element of elements)
    entities.set(
      `${element.type[0]}${element.id}`,
      element.type === 'node'
        ? { id: `n${element.id}`, tags: element.tags ?? {}, loc: [element.lon, element.lat] }
        : { id: `w${element.id}`, tags: element.tags, nodes: element.nodes.map((n) => `n${n}`) },
    )
  const { byWay } = analyse({
    base: { entities },
    local: { entities: new Map() },
    hasEntity: (key) => entities.get(key),
  })
  const wrong: string[] = []
  for (const element of elements) {
    if (element.type !== 'way') continue
    const item = ZONE_CASES.find((c) => c.id === element.tags.name)
    if (!item) continue
    const result = byWay.get(`w${element.id}`)
    const role = (result && wayRole(result)) ?? 'none'
    if (role !== item.role) wrong.push(`${item.id}: expected ${item.role}, got ${role}`)
  }
  if (wrong.length > 0) {
    console.error(`zones: cases with another role:\n${wrong.join('\n')}`)
    process.exit(1)
  }

  // nodes first, then ways, as the OSM API answers
  const order = { node: 0, way: 1 }
  elements.sort((a, c) => (a.type === c.type ? a.id - c.id : order[a.type] - order[c.type]))
  const counts = { node: 0, way: 0, relation: 0 }
  for (const element of elements) counts[element.type]++
  const json = JSON.stringify({ version: '0.6', generator: 'maid fixtures-zones', elements })
  const outDir = join(import.meta.dir, '../../fixtures')
  await Bun.write(join(outDir, 'zones.json.gz'), Bun.gzipSync(Buffer.from(json)))
  const meta = {
    name: scene.name,
    description: scene.description,
    bbox: scene.bbox,
    center: scene.center,
    zoom: scene.zoom,
    counts,
    source: { script: 'tools/fixtures/zones.ts' },
    attribution: 'Made up for the tests, not OSM data',
    sha256: new Bun.CryptoHasher('sha256').update(json).digest('hex'),
  }
  await Bun.write(join(outDir, 'zones.meta.json'), `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`zones: ${counts.node} nodes, ${counts.way} ways; wrote ${outDir}/zones.json.gz`)
}
