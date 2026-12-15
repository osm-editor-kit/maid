import { describe, expect, test } from 'bun:test'
import type { RemoteFetch } from '@osm-editor-kit/maid-core'
import type { DataLayerConfig, FileLayer } from './config.ts'
import { layersOf } from './layers.ts'
import {
  addedWithoutLinked,
  linkedConfig,
  linkedLayerOptions,
  linkMayLoad,
  loadLinkedLayer,
} from './link.ts'
import { linkedLayerId, type LinkedLayer } from './url.ts'

const URL_OF = 'https://example.org/data/bike-parking.geojson'
const LINK: LinkedLayer = { url: URL_OF, kind: 'geojson' }
const EMPTY = '{"type":"FeatureCollection","features":[]}'

/** A stub editor fetch that counts the requests and answers with `respond` */
function stub(respond: () => Promise<Response> | Response) {
  const urls: string[] = []
  const send: RemoteFetch = async (url) => {
    urls.push(String(url))
    return respond()
  }
  return { send, urls }
}

/** The error a promise rejects with, or undefined when it resolves */
function failureOf(promise: Promise<unknown>): Promise<Error | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
  )
}

describe('when a link may load its layer', () => {
  test('under automation nothing is loaded from a link', () => {
    expect(linkMayLoad({}, true)).toBe(false)
  })

  test('a person’s browser loads a linked address, but not one that is switched off', () => {
    expect(linkMayLoad({}, false)).toBe(true)
    expect(linkMayLoad({ hidden: true }, false)).toBe(false)
  })
})

describe('loading the layer of a link, through the add path', () => {
  test('one request, and the layer keeps the id of its address and the name of its file', async () => {
    const { send, urls } = stub(() => new Response(EMPTY))
    const loaded = await loadLinkedLayer(LINK, send)
    expect(urls).toEqual([URL_OF])
    expect(linkedConfig(LINK, loaded)).toEqual({
      id: linkedLayerId(LINK),
      name: 'bike-parking',
      kind: 'geojson',
      url: URL_OF,
    })
  })

  test('an address that does not answer gives the reason in plain words', async () => {
    // the editor's fetch answers a non-2xx status with a response that has it
    const { send } = stub(() => new Response(null, { status: 404 }))
    const failure = await failureOf(loadLinkedLayer(LINK, send))
    expect(failure?.message).toBe('The server answered 404.')
  })

  test('an answer that is not GeoJSON is refused, and the layer is not made', async () => {
    const { send } = stub(() => new Response('<html></html>'))
    expect(await failureOf(loadLinkedLayer(LINK, send))).toBeInstanceOf(Error)
  })

  test('the query of an address is kept for the session, one per address', () => {
    const options = linkedLayerOptions(LINK, stub(() => new Response(EMPTY)).send)
    expect([...options.queryKey]).toEqual(['data-layers', 'link', URL_OF, 'geojson'])
    expect(options.staleTime).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('a link adds exactly one layer, and nothing is stored for it', () => {
  const config: DataLayerConfig[] = [
    { id: 'c1', name: 'Config', kind: 'geojson', url: 'https://a.org/x.geojson', color: '#ff7a00' },
  ]
  const added: DataLayerConfig[] = [
    {
      id: 'user-1',
      name: 'Added',
      kind: 'geojson',
      url: 'https://b.org/y.geojson',
      color: '#7bc31a',
    },
  ]
  const files: FileLayer[] = []

  test('the link is one more layer, after the added ones, with its own origin', async () => {
    const { send } = stub(() => new Response(EMPTY))
    const linked = linkedConfig(LINK, await loadLinkedLayer(LINK, send))
    const listed = layersOf(config, added, files, [linked])
    expect(listed.map((layer) => [layer.id, layer.origin])).toEqual([
      ['c1', 'config'],
      ['user-1', 'added'],
      [linkedLayerId(LINK), 'link'],
    ])
    expect(listed).toHaveLength(config.length + added.length + 1)
  })

  test('the options of the link win over what the file says', () => {
    const link: LinkedLayer = {
      url: 'https://a.org/n.pmtiles',
      kind: 'pmtiles',
      name: 'Net',
      color: '#00a6c7',
      filter: { key: 'class', values: ['main'] },
      sourceLayers: ['roads'],
    }
    expect(linkedConfig(link, { kind: 'pmtiles', sourceLayers: ['roads', 'water'] })).toMatchObject(
      {
        name: 'Net',
        color: '#00a6c7',
        filter: { key: 'class', values: ['main'] },
        sourceLayers: ['roads'],
      },
    )
  })

  test('a layer the person added and the link names too is listed once', () => {
    const own = [{ ...added[0]!, url: URL_OF }, added[0]!]
    expect(addedWithoutLinked(own, [linkedConfig(LINK, undefined)])).toEqual([added[0]!])
  })

  test('that holds for a PMTiles layer too, whose names were read from the file', () => {
    const own: DataLayerConfig = {
      id: 'user-2',
      name: 'Net',
      kind: 'pmtiles',
      url: 'https://a.org/n.pmtiles',
      sourceLayers: ['default'],
    }
    const link: LinkedLayer = { url: own.url, kind: 'pmtiles' }
    expect(addedWithoutLinked([own], [linkedConfig(link, undefined)])).toEqual([])
  })

  test('without a link nothing is added, and a link never takes the stored list', () => {
    expect(layersOf(config, added, files).map((layer) => layer.origin)).toEqual(['config', 'added'])
    // the stored list is the input as it is: a link is a separate argument, never pushed into it
    expect(added).toHaveLength(1)
  })
})
