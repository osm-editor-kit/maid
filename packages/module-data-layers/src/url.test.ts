import { describe, expect, test } from 'bun:test'
import { createUrlParams } from '@osm-editor-kit/maid-core'
import {
  fromIdData,
  linkedLayerId,
  linkedLayerName,
  linkOf,
  parseAsDataLinks,
  toIdData,
  type LinkedLayer,
} from './url.ts'

const parse = (value: string) => parseAsDataLinks.parse(value)
/** The addresses of a value that is read */
const urls = (value: string) => parse(value)?.map((layer) => layer.url) ?? null

describe('the data parameter: one address, as links had it from the start', () => {
  test('GeoJSON, GPX and PMTiles, https or a path on this server, with the kind of the address', () => {
    expect(parse('https://example.org/bike.geojson')).toEqual([
      { url: 'https://example.org/bike.geojson', kind: 'geojson' },
    ])
    expect(parse('https://example.org/x.pmtiles?v=2')?.[0]?.kind).toBe('pmtiles')
    expect(parse('https://example.org/Ride%20one.gpx?v=2')).toEqual([
      { url: 'https://example.org/Ride%20one.gpx?v=2', kind: 'gpx' },
    ])
    expect(urls('/data/parking.json')).toEqual(['/data/parking.json'])
    expect(urls('  https://example.org/a.geojson ')).toEqual(['https://example.org/a.geojson'])
  })

  test('an address with commas and semicolons of its own is one address', () => {
    const url = 'https://example.org/wfs?bbox=13.1,52.3,13.7,52.6;x=1&path=a,b'
    expect(urls(url)).toEqual([url])
    expect(parseAsDataLinks.serialize(parse(url) ?? [])).toBe(url)
  })

  test('nothing, another scheme, a protocol-relative address, KML and nameless vector tiles give no opinion', () => {
    for (const value of [
      '',
      '   ',
      'javascript:alert(1)',
      '//example.org/a.geojson',
      'https://example.org/map.kml',
      'https://t.example.org/{z}/{x}/{y}.pbf',
    ])
      expect(parse(value)).toBeNull()
  })
})

describe('the data parameter: several layers with options', () => {
  const VALUE =
    'https://example.org/mask.pmtiles;name:Mask;color:ff26d4,https://example.org/net.pmtiles;name:Main network;filter:class=main|side'
  const LAYERS: LinkedLayer[] = [
    { url: 'https://example.org/mask.pmtiles', kind: 'pmtiles', name: 'Mask', color: '#ff26d4' },
    {
      url: 'https://example.org/net.pmtiles',
      kind: 'pmtiles',
      name: 'Main network',
      filter: { key: 'class', values: ['main', 'side'] },
    },
  ]

  test('is read and written the same', () => {
    expect(parse(VALUE)).toEqual(LAYERS)
    expect(parseAsDataLinks.serialize(LAYERS)).toBe(VALUE)
  })

  test('every option of the panel survives, whatever is in the texts', () => {
    const layers: LinkedLayer[] = [
      {
        url: 'https://t.example.org/{z}/{x}/{y}.pbf',
        kind: 'vector',
        name: '50 %, rot; name:x,https://a.b/',
        color: '#00a6c7',
        sourceLayers: ['roads', 'water, old'],
        filter: { key: 'name', values: ['A, B', 'C; D'] },
        hidden: true,
      },
      { url: 'https://example.org/track?id=1', kind: 'gpx' },
      { url: 'https://example.org/a;name:b,https://c.d/e.geojson', kind: 'geojson' },
    ]
    layers.push(
      { url: 'https://example.org/~user/a~,b~~', kind: 'geojson', name: 'ends with ~' },
      { url: 'https://example.org/wfs?types=a,/b;v:1', kind: 'geojson' },
    )
    const value = parseAsDataLinks.serialize(layers)
    // as a link built with URLSearchParams, and as the address bar gives it back
    const read = parse(
      new URLSearchParams(new URLSearchParams({ data: value }).toString()).get('data') ?? '',
    )
    expect(read).toEqual(layers)
  })

  test('a layer that cannot be used is left out, the others stay; an unknown colour is no colour', () => {
    expect(parse('https://a.org/x.kml,https://a.org/y.geojson;color:red')).toEqual([
      { url: 'https://a.org/y.geojson', kind: 'geojson' },
    ])
  })

  test('the same address twice is one layer, with another filter it is a second', () => {
    expect(parse('https://a.org/y.json,https://a.org/y.json;name:B')).toHaveLength(1)
    expect(parse('https://a.org/y.json;filter:a=1,https://a.org/y.json;filter:a=2')).toHaveLength(2)
  })

  test('an option of a later version is left out, the layer stays', () => {
    expect(parse('https://a.org/y.json;opacity:0.5;name:Y')).toEqual([
      { url: 'https://a.org/y.json', kind: 'geojson', name: 'Y' },
    ])
  })

  test('the same tiles with other source layers are another layer', () => {
    const tiles = 'https://t.example.org/{z}/{x}/{y}.pbf'
    expect(parse(`${tiles};layers:roads,${tiles};layers:water`)).toHaveLength(2)
  })

  test('a layer of the panel as a link: the names of a PMTiles file are left to the file', () => {
    expect(
      linkOf({
        id: 'user-1',
        name: 'Net',
        kind: 'pmtiles',
        url: 'https://a.org/n.pmtiles',
        color: '#00a6c7',
        sourceLayers: ['default'],
      }),
    ).toEqual({ url: 'https://a.org/n.pmtiles', kind: 'pmtiles', name: 'Net', color: '#00a6c7' })
  })
})

describe("iD's links", () => {
  test('the gpx address is taken as it is, and goes back without the options', () => {
    expect(fromIdData('https://example.org/Ride%20one.gpx?a=1;b=2', 'gpx')).toBe(
      'https://example.org/Ride%20one.gpx?a=1;b=2',
    )
    expect(fromIdData('https://example.org/a.gpx?a=1|2', 'gpx')).toBe(
      'https://example.org/a.gpx?a=1|2',
    )
    expect(fromIdData('https://example.org/map.kml', 'gpx')).toBeUndefined()
    expect(toIdData('https://a.org/x.geojson;hidden:yes,https://a.org/y.gpx;name:Y')).toBe(
      'https://a.org/y.gpx',
    )
  })

  test("the fork's data_layers: name, colour and filter; its overlay and tracker marks are left out", () => {
    const value = fromIdData(
      'https://tilda-geo.de/api/uploads/mask.pmtiles|Maske|ff26d4||o;https://tilda-geo.de/api/uploads/netz.pmtiles|Zuteilung %7C Netz|c0f|account=fmc_8||mapping;/data/b.geojson|B',
      'data_layers',
    )
    expect(value).toBe(
      'https://tilda-geo.de/api/uploads/mask.pmtiles;name:Maske;color:ff26d4,https://tilda-geo.de/api/uploads/netz.pmtiles;name:Zuteilung | Netz;color:cc00ff;filter:account=fmc_8,/data/b.geojson;name:B',
    )
    expect(parse(value ?? '')).toHaveLength(3)
  })
})

test('the parameter is declared under its name, and the app does not own it', () => {
  const { handle } = createUrlParams(['map', 'id']).declare(
    { name: 'data', parser: parseAsDataLinks, options: { history: 'replace' } },
    'data-layers',
  )
  expect(handle.name).toBe('data')
  expect(handle.iD).toBeUndefined()
})

describe('the name and the id of a linked layer', () => {
  test('the name is the file name without its extension, decoded', () => {
    expect(linkedLayerName('https://example.org/data/bike-parking.geojson')).toBe('bike-parking')
    expect(linkedLayerName('https://example.org/x/Radwege%20Berlin.json?v=1')).toBe(
      'Radwege Berlin',
    )
    expect(linkedLayerName('/data/parking.pmtiles#x')).toBe('parking')
  })

  test('a name with nothing to show is "Linked data"', () => {
    expect(linkedLayerName('https://example.org/')).toBe('example.org')
    expect(linkedLayerName('/')).toBe('Linked data')
  })

  test('the id is the same for the same address, and a layer id as the checks allow', () => {
    const layer = { url: 'https://example.org/bike.geojson' }
    expect(linkedLayerId(layer)).toBe(linkedLayerId({ ...layer }))
    expect(linkedLayerId(layer)).not.toBe(
      linkedLayerId({ url: 'https://example.org/other.geojson' }),
    )
    expect(linkedLayerId(layer)).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
  })
})
