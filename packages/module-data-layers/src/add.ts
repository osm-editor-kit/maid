/**
 * Adding a layer from the form: the checks of the form (no network), then the checks that need the
 * data (one request per layer, a second one for vector tiles without layer names; made only when a person adds it). Errors are plain sentences.
 */
import {
  HttpError,
  RateLimitedError,
  type RemoteFetch,
  tileEncodingOfContentType,
  tileEncodingOfUrl,
  type TileEncoding,
} from '@osm-editor-kit/maid-core'
import { queryOptions } from '@tanstack/react-query'
import {
  checkDataLayerConfig,
  checkLayerUrl,
  colorSchema,
  GPX_PATTERN,
  kmlMessage,
  KML_PATTERN,
  parseSourceLayers,
  tileJsonAddress,
  tileTemplate,
  type Checked,
  type DataLayerConfig,
  type DataLayerKind,
  type FileLayer,
} from './config.ts'
import { parseFilterText } from './filter.ts'
import { parseGeoJson, type GeoJsonData } from './geojson.ts'
import { isGpxText, isKmlText, parseGpx } from './gpx.ts'
import { m } from './messages.ts'
import { readPmtilesLayers, sourceLayerNames } from './pmtiles.ts'

export type AddInput = {
  name: string
  kind: DataLayerKind
  url: string
  /** Vector tiles: the source layers, separated by commas. Empty: read from the server's description of the tiles */
  sourceLayers: string
  /** `key=value`, or empty for every feature (filter.ts) */
  filter: string
  color: string
  /** A GeoJSON or GPX file from the person's computer. When given, `url` is not used. */
  file?: File
}

export type Added = { kind: 'url'; layer: DataLayerConfig } | { kind: 'file'; layer: FileLayer }

/** The address of the form; the address of one vector tile is read as the template of all */
function addressOf(input: AddInput): string {
  const url = input.url.trim()
  return input.kind === 'vector' ? tileTemplate(url) : url
}

/** The checks of the form that need no network */
export function checkAddInput(input: AddInput) {
  const errors: string[] = []
  if (input.name.trim() === '') errors.push(m.data_layers_error_name_missing())
  if (input.file) {
    if (input.kind !== 'geojson' && input.kind !== 'gpx')
      errors.push(m.data_layers_error_file_kind())
  } else {
    const urlError = checkLayerUrl(addressOf(input), input.kind)
    if (urlError) errors.push(urlError)
  }
  if (!colorSchema.safeParse(input.color).success) errors.push(m.data_layers_error_colour_missing())
  if (parseFilterText(input.filter) === null) errors.push(m.data_layers_error_filter())
  return errors
}

/** A new id for a layer added here. Not a secret, only unique enough within one browser. */
export function newLayerId(prefix: 'user' | 'file') {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/** What a request was for: its failure texts say it in the person's words */
export type FailureOf = 'data' | 'pmtiles' | 'gpx'

/** Says what went wrong with a request, in plain words. A network error is a `TypeError`. */
export function describeFailure(error: unknown, of: FailureOf) {
  if (error instanceof TypeError) {
    if (of === 'pmtiles') return new Error(m.data_layers_failure_pmtiles_unreachable())
    if (of === 'gpx') return new Error(m.data_layers_failure_gpx_unreachable())
    return new Error(m.data_layers_failure_data_unreachable())
  }
  const reason = error instanceof Error ? error.message : String(error)
  if (of === 'pmtiles') return new Error(m.data_layers_failure_pmtiles_reason({ reason }))
  if (of === 'gpx') return new Error(m.data_layers_failure_gpx_reason({ reason }))
  return new Error(m.data_layers_failure_data_reason({ reason }))
}

/**
 * A request for the data itself, through the editor's fetch (the `data` gate, the time limit). A failure to
 * reach the server is said in plain words. A non-2xx answer comes back as a response with its status, so the
 * checks below read it as before; the editor's fetch has already cancelled its body.
 */
async function probe(send: RemoteFetch, url: string): Promise<Response> {
  try {
    return await send(url)
  } catch (error) {
    if (error instanceof HttpError || error instanceof RateLimitedError) {
      return new Response(null, { status: error.status })
    }
    throw describeFailure(error, 'data')
  }
}

/** The kind a text is read as, and its GeoJSON: a GPX file or a GeoJSON one, and KML is refused */
type ReadText = { kind: 'geojson' | 'gpx'; data: GeoJsonData }

/**
 * Reads the text of a file or of an address. KML is refused. GPX is read as GPX when the form says GPX, when the
 * name is `.gpx`, or when the text is GPX XML; anything else is GeoJSON. `name` is a file name or an address.
 */
async function readText(
  text: string,
  name: string,
  gpxChosen: boolean,
): Promise<Checked<ReadText>> {
  if (KML_PATTERN.test(name) || isKmlText(text)) return { ok: false, errors: [kmlMessage()] }
  if (gpxChosen || GPX_PATTERN.test(name) || isGpxText(text)) {
    const gpx = await parseGpx(text)
    return gpx.ok ? { ok: true, value: { kind: 'gpx', data: gpx.value } } : gpx
  }
  const geojson = parseGeoJson(text)
  return geojson.ok ? { ok: true, value: { kind: 'geojson', data: geojson.value } } : geojson
}

/** The source layers a tile server names in its description of the tiles (TileJSON); none when it has no such description */
async function readTileJsonLayers(send: RemoteFetch, template: string): Promise<string[]> {
  const address = tileJsonAddress(template)
  if (address === undefined) return []
  const response = await probe(send, address)
  if (!response.ok) return []
  try {
    return sourceLayerNames(await response.json())
  } catch {
    // an answer that is no JSON (a web page) names no layers
    return []
  }
}

/** What the address told: the kind the layer has, its source layers and the format of its tiles */
type Found = { kind: DataLayerKind; sourceLayers?: string[]; encoding?: TileEncoding | undefined }

/**
 * The checks that need the data: GeoJSON and GPX are fetched and read (a GeoJSON address that answers with GPX is
 * a GPX layer), PMTiles has its header and layer names read, vector tiles get one test tile and, without typed source layers, the server's TileJSON. Returns the kind the
 * layer has, the source layers it needs and the format of its tiles (MVT or MLT).
 */
async function checkRemote(send: RemoteFetch, input: AddInput, url: string): Promise<Found> {
  if (input.kind === 'geojson' || input.kind === 'gpx') {
    const response = await probe(send, url)
    if (!response.ok)
      throw new Error(m.data_layers_error_server_status({ status: response.status }))
    const read = await readText(await response.text(), url, input.kind === 'gpx')
    if (!read.ok) throw new Error(read.errors.join(' '))
    return { kind: read.value.kind }
  }
  if (input.kind === 'pmtiles') {
    try {
      return { kind: 'pmtiles', ...(await readPmtilesLayers(url, send)) }
    } catch (error) {
      throw describeFailure(error, 'pmtiles')
    }
  }
  const typed = parseSourceLayers(input.sourceLayers)
  const sourceLayers = typed.length > 0 ? typed : await readTileJsonLayers(send, url)
  if (sourceLayers.length === 0) throw new Error(m.data_layers_error_vector_needs_layers())
  // Any answer to the test tile counts as reachable: a server may answer an empty tile with 404.
  const tile = url.replaceAll('{z}', '0').replaceAll('{x}', '0').replaceAll('{y}', '0')
  const response = await probe(send, tile)
  await response.body?.cancel()
  return {
    kind: 'vector',
    sourceLayers,
    // the address says it, else the content type of the tile
    encoding:
      tileEncodingOfUrl(url) === 'mlt'
        ? 'mlt'
        : tileEncodingOfContentType(response.ok ? response.headers.get('Content-Type') : null),
  }
}

/**
 * The data of a GPX layer's address, for the map. A layer keeps its address, not its data, so the map reads it again
 * here (once per address, through the editor's fetch). Throws with the reason in plain words.
 */
export async function readGpxAddress(url: string, send: RemoteFetch): Promise<GeoJsonData> {
  const response = await probe(send, url)
  if (!response.ok) throw new Error(m.data_layers_error_server_status({ status: response.status }))
  const read = await parseGpx(await response.text())
  if (!read.ok) throw new Error(read.errors.join(' '))
  return read.value
}

/** The query of a GPX address's data. Kept for the session, like the PMTiles reads (`pmtilesLayersOptions`). */
export function gpxAddressOptions(url: string, send: RemoteFetch) {
  return queryOptions({
    queryKey: ['data-layers', 'gpx', url] as const,
    queryFn: () => readGpxAddress(url, send),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
}

/**
 * Checks a layer the person typed or chose and turns it into what the module stores. Makes at most
 * one request per layer (two for vector tiles whose layer names it has to read), through `send` (the editor's fetch), and none when the form's own checks fail.
 */
export async function addDataLayer(input: AddInput, send: RemoteFetch): Promise<Checked<Added>> {
  const errors = checkAddInput(input)
  if (errors.length > 0) return { ok: false, errors }
  const name = input.name.trim()
  const filter = parseFilterText(input.filter) ?? undefined

  if (input.file) {
    const file = input.file
    let text: string
    try {
      text = await file.text()
    } catch {
      return { ok: false, errors: [m.data_layers_error_file_unreadable({ name: file.name })] }
    }
    const read = await readText(text, file.name, input.kind === 'gpx')
    if (!read.ok)
      return {
        ok: false,
        errors: [
          m.data_layers_error_file_reason({ name: file.name, reason: read.errors.join(' ') }),
        ],
      }
    const layer: FileLayer = {
      id: newLayerId('file'),
      name,
      color: input.color,
      ...(filter ? { filter } : {}),
      data: read.value.data,
    }
    return { ok: true, value: { kind: 'file', layer } }
  }

  const url = addressOf(input)
  let found: Found
  try {
    found = await checkRemote(send, input, url)
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)] }
  }
  const checked = checkDataLayerConfig({
    id: newLayerId('user'),
    name,
    kind: found.kind,
    url,
    color: input.color,
    ...(filter ? { filter } : {}),
    ...(found.sourceLayers !== undefined ? { sourceLayers: found.sourceLayers } : {}),
    // MVT is the default and is not stored
    ...(found.encoding === 'mlt' ? { encoding: 'mlt' } : {}),
  })
  if (!checked.ok) return { ok: false, errors: checked.errors }
  return { ok: true, value: { kind: 'url', layer: checked.value } }
}
