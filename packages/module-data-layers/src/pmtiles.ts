/**
 * PMTiles: reading the layer names of an archive, and registering the protocol that lets MapLibre
 * read `pmtiles://` sources.
 */
import type { RemoteFetch, TileEncoding } from '@osm-editor-kit/maid-core'
import { queryOptions } from '@tanstack/react-query'
import { addProtocol } from 'maplibre-gl'
import { EtagMismatch, PMTiles, Protocol, TileType, type RangeResponse, type Source } from 'pmtiles'
import { z } from 'zod'
import { m } from './messages.ts'

/** The part of an archive's metadata that is read. Other members are not checked. */
const metadataSchema = z.object({
  // a layer without a non-empty id is dropped on its own
  vector_layers: z
    .array(
      z
        .object({ id: z.string().min(1) })
        .nullable()
        .catch(null),
    )
    .catch([]),
})

/** The layer names in an archive's metadata (`vector_layers`), in order, without repeats */
export function sourceLayerNames(metadata: unknown) {
  const result = metadataSchema.safeParse(metadata)
  if (!result.success) return []
  const names = new Set<string>()
  for (const layer of result.data.vector_layers) if (layer !== null) names.add(layer.id)
  return [...names]
}

/**
 * An archive read through the editor's fetch: each range is one request through `send`, so the gate, the
 * time limit and the automation check apply. The library's default source calls the global fetch instead.
 */
class EditorSource implements Source {
  private readonly url: string
  private readonly send: RemoteFetch
  private readonly signal: AbortSignal | undefined
  /** Set when the file changed: the browser's cache still has ranges of the old one */
  private mustReload = false

  constructor(url: string, send: RemoteFetch, signal: AbortSignal | undefined) {
    this.url = url
    this.send = send
    this.signal = signal
  }

  getKey(): string {
    return this.url
  }

  // The library hands over the ETag of the last answer. It is not sent back as `If-Match`: that header needs the server's
  // CORS consent, which a server that allows ranges often does not give (tilda-geo.de), and the library's own
  // FetchSource leaves it out for the same reason. A changed file is found by the ETag of the answer.
  async getBytes(offset: number, length: number, _signal?: AbortSignal, etag?: string) {
    const headers: Record<string, string> = { Range: `bytes=${offset}-${offset + length - 1}` }
    const response = await this.send(this.url, {
      headers,
      signal: this.signal,
      ...(this.mustReload ? { cache: 'reload' as const } : {}),
    })
    const data = await response.arrayBuffer()
    // a server that ignores the range answers 200 with the whole file: the part is cut here
    const part = response.status === 206 ? data : data.slice(offset, offset + length)
    const result: RangeResponse = { data: part }
    const tag = response.headers.get('ETag')
    // a weak ETag says nothing about the bytes
    if (tag && !tag.startsWith('W/')) {
      if (etag && tag !== etag) {
        // the library reads the archive once more after this error
        this.mustReload = true
        throw new EtagMismatch(`The file changed: ETag ${tag}, not ${etag}`)
      }
      result.etag = tag
    }
    return result
  }
}

/** What an archive says about itself: its layer names and the format of its tiles */
export type PmtilesInfo = { sourceLayers: string[]; encoding: TileEncoding }

async function readArchive(
  url: string,
  send: RemoteFetch,
  signal: AbortSignal | undefined,
): Promise<PmtilesInfo> {
  const archive = new PMTiles(new EditorSource(url, send, signal))
  const header = await archive.getHeader()
  const mlt = header.tileType === TileType.Mlt
  if (!mlt && header.tileType !== TileType.Mvt) throw new Error(m.data_layers_pmtiles_not_vector())
  const names = sourceLayerNames(await archive.getMetadata())
  if (names.length === 0) throw new Error(m.data_layers_pmtiles_no_layers())
  return { sourceLayers: names, encoding: mlt ? 'mlt' : 'mvt' }
}

/** The layer names and the tile format of a PMTiles archive. Makes requests (ranges of the archive) through `send`. */
export function readPmtilesLayers(url: string, send: RemoteFetch, signal?: AbortSignal) {
  return readArchive(url, send, signal)
}

/**
 * The layer names and the tile format of an archive, as a query per address. The header is read once per session; a failed
 * read is not retried. It is tried again when the layer is shown again.
 */
export function pmtilesLayersOptions(url: string, send: RemoteFetch) {
  return queryOptions({
    queryKey: ['data-layers', 'pmtiles-layers', url] as const,
    queryFn: ({ signal }) => readPmtilesLayers(url, send, signal),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
}

/** The function that registers a protocol: maplibre-gl's `addProtocol`, or a stand-in in a test */
export type AddProtocol = typeof addProtocol

/**
 * Registers the `pmtiles` protocol with MapLibre. This is the one imperative MapLibre call of the package: `addProtocol`
 * is a static of the library, not of a map, and react-map-gl has no declarative form for it. The module's setup makes
 * the call, once per editor, and it must run before a `pmtiles://` source is added (a layer's, drawn later). Calling it
 * again only replaces the loader under the name.
 */
export function registerPmtilesProtocol(add: AddProtocol = addProtocol) {
  add('pmtiles', new Protocol().tile)
}
