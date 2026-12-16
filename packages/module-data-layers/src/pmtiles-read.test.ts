import { describe, expect, test } from 'bun:test'
import type { RemoteFetch } from '@osm-editor-kit/maid-core'
import { pmtilesLayersOptions, readPmtilesLayers } from './pmtiles.ts'

const ARCHIVE = 'https://tiles.example.org/data.pmtiles'

/** A fake of the editor's fetch: answers every range with 127 zero bytes (not an archive), records the calls */
function recording() {
  const calls: { url: string; headers: unknown }[] = []
  const send: RemoteFetch = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers })
    return new Response(new Uint8Array(127), { status: 206 })
  }
  return { send, calls }
}

describe('reading a PMTiles archive', () => {
  test('every range is a request through the editor fetch, to the archive address', async () => {
    const { send, calls } = recording()
    const failure = await readPmtilesLayers(ARCHIVE, send).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every((call) => call.url === ARCHIVE)).toBe(true)
    expect(calls[0]?.headers).toMatchObject({ Range: expect.stringMatching(/^bytes=0-/) })
  })

  test('no request has If-Match: a server that allows ranges need not allow that header (CORS)', async () => {
    const headers: Headers[] = []
    // a header of a valid archive (version 3, MVT) with a root directory of no entries, so more than one range is read
    const bytes = new Uint8Array(16384)
    const view = new DataView(bytes.buffer)
    bytes.set(new TextEncoder().encode('PMTiles'), 0)
    view.setUint8(7, 3)
    view.setBigUint64(8, 127n, true) // root directory
    view.setBigUint64(16, 1n, true)
    view.setBigUint64(24, 20000n, true) // metadata, outside the first range
    view.setBigUint64(32, 60n, true)
    view.setUint8(97, 1) // no compression
    view.setUint8(98, 1)
    view.setUint8(99, 1) // MVT
    const metadata = new TextEncoder().encode('{"vector_layers":[{"id":"default"}]}'.padEnd(60))
    const send: RemoteFetch = async (_url, init) => {
      const sent = new Headers(init?.headers)
      headers.push(sent)
      const first = sent.get('Range')?.startsWith('bytes=0-')
      return new Response(first ? bytes : metadata, { status: 206, headers: { ETag: '"a"' } })
    }
    expect(await readPmtilesLayers(ARCHIVE, send)).toEqual({
      sourceLayers: ['default'],
      encoding: 'mvt',
    })
    expect(headers).toHaveLength(2)
    expect(headers.some((sent) => sent.has('If-Match'))).toBe(false)
  })

  test('the query of an archive is keyed by its address, not retried, and kept for the session', () => {
    const options = pmtilesLayersOptions(ARCHIVE, recording().send)
    expect([...options.queryKey]).toEqual(['data-layers', 'pmtiles-layers', ARCHIVE])
    expect(options.retry).toBe(false)
    expect(options.gcTime).toBe(Infinity)
  })
})
