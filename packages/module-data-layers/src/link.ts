/**
 * The data layers a link names (`?data=…`, url.ts). The URL is the state: a layer is shown while the URL names it,
 * switching it off writes `hidden:yes` there, and removing it takes it out. Nothing is stored, so a link alone never
 * writes storage (docs/architecture/08-url-state.md, rule 5).
 *
 * A layer is loaded once per address, through the module's own add path (`addDataLayer`, which checks the
 * address through the editor's fetch, so the `data` gate and the time limit apply), as a TanStack Query on the
 * editor's client. The map draws it when the query has a result.
 */
import {
  isAutomated,
  type RemoteFetch,
  type UrlParamHandle,
  type TileEncoding,
} from '@osm-editor-kit/maid-core'
import { useUrlParam } from '@osm-editor-kit/maid-core/react'
import { queryOptions, useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { addDataLayer } from './add.ts'
import { PALETTE, type DataLayerConfig } from './config.ts'
import { m } from './messages.ts'
import { linkedLayerId, linkedLayerName, linkOf, type LinkedLayer } from './url.ts'

/**
 * Whether a link may load this layer now. Under automation (AGENTS.md, core rule 1) nothing remote is loaded from a
 * link, so the benchmark browser and the checks never fetch the address. A person's browser loads it, unless it is hidden.
 */
export function linkMayLoad(layer: Pick<LinkedLayer, 'hidden'>, automated: boolean) {
  return !automated && layer.hidden !== true
}

/** What reading the address tells about a layer: the kind it really has, its source layers and the format of its tiles */
export type LoadedLink = Pick<DataLayerConfig, 'kind' | 'sourceLayers'> & {
  encoding?: TileEncoding | undefined
}

/**
 * Checks the address of a linked layer through `send` (one request for GeoJSON, the header for PMTiles). Throws with the
 * reason in plain words when it does not give a layer.
 */
export async function loadLinkedLayer(
  { url, kind, sourceLayers }: LinkedLayer,
  send: RemoteFetch,
): Promise<LoadedLink> {
  const result = await addDataLayer(
    {
      name: linkedLayerName(url),
      kind,
      url,
      sourceLayers: sourceLayers?.join(',') ?? '',
      filter: '',
      // the form needs one; the layer's own colour is settled with the others (`layersOf`)
      color: PALETTE[0],
    },
    send,
  )
  if (!result.ok) throw new Error(result.errors.join(' '))
  if (result.value.kind !== 'url') throw new Error(m.data_layers_error_link_not_file())
  const { layer } = result.value
  return {
    kind: layer.kind,
    sourceLayers: layer.sourceLayers,
    ...('encoding' in layer && layer.encoding ? { encoding: layer.encoding } : {}),
  }
}

/** The query of one address. Kept for the session, like the PMTiles reads (`pmtilesLayersOptions`). */
export function linkedLayerOptions(layer: LinkedLayer, send: RemoteFetch) {
  return queryOptions({
    queryKey: ['data-layers', 'link', layer.url, layer.kind] as const,
    queryFn: () => loadLinkedLayer(layer, send),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
}

/** A linked layer as the list and the map take it. `loaded` has what its address told, once it is read. */
export function linkedConfig(layer: LinkedLayer, loaded: LoadedLink | undefined): DataLayerConfig {
  const kind = loaded?.kind ?? layer.kind
  // names the link gives win over all the names of the file
  const sourceLayers = layer.sourceLayers ?? loaded?.sourceLayers
  return {
    id: linkedLayerId(layer),
    name: layer.name ?? linkedLayerName(layer.url),
    url: layer.url,
    kind,
    ...(layer.color ? { color: layer.color } : {}),
    ...(layer.filter ? { filter: layer.filter } : {}),
    ...(sourceLayers && (kind === 'vector' || kind === 'pmtiles') ? { sourceLayers } : {}),
    ...(loaded?.encoding ? { encoding: loaded.encoding } : {}),
  } as DataLayerConfig
}

/**
 * The layers a link names, and how to change them. `load` is false in the panel: it reads the queries the map runs, and
 * never starts a load of its own.
 */
export function useLinkedLayers(
  handle: UrlParamHandle<LinkedLayer[]>,
  send: RemoteFetch,
  options: { load: boolean },
) {
  const [value, setValue] = useUrlParam(handle)
  const links = useMemo(() => value ?? [], [value])
  const automated = isAutomated()
  // the same address with two filters is one query; `useQueries` wants each key once
  const addresses = useMemo(
    () => [...new Map(links.map((link) => [`${link.kind} ${link.url}`, link])).keys()],
    [links],
  )
  const loads = useQueries({
    queries: addresses.map((address) => {
      const same = links.filter((link) => `${link.kind} ${link.url}` === address)
      const link = same.find((entry) => !entry.hidden) ?? same[0]!
      return {
        ...linkedLayerOptions(link, send),
        enabled: options.load && linkMayLoad(link, automated),
      }
    }),
    combine: (results) => results.map(({ data, error }) => ({ data, error })),
  })
  return useMemo(() => {
    const loadOf = (link: LinkedLayer) => loads[addresses.indexOf(`${link.kind} ${link.url}`)]
    const idOf = (link: LinkedLayer) => linkedLayerId(link)
    const write = (next: LinkedLayer[]) => void setValue(next.length > 0 ? next : null)
    return {
      /** Every layer of the link, read or not: what the list shows */
      layers: links.map((link) => linkedConfig(link, loadOf(link)?.data)),
      /** The ids of the layers whose address was read: only these are drawn */
      ready: links.filter((link) => loadOf(link)?.data !== undefined).map(idOf),
      hidden: links.filter((link) => link.hidden).map(idOf),
      problems: Object.fromEntries(
        links.flatMap((link) => {
          const error = loadOf(link)?.error
          return error
            ? [[idOf(link), m.data_layers_linked_error({ reason: describe(error) })]]
            : []
        }),
      ) as Record<string, string>,
      add: (link: LinkedLayer) =>
        write([...links.filter((entry) => idOf(entry) !== idOf(link)), link]),
      remove: (id: string) => write(links.filter((link) => idOf(link) !== id)),
      setHidden: (id: string, hidden: boolean) =>
        write(
          links.map((link) => {
            if (idOf(link) !== id) return link
            const { hidden: _before, ...rest } = link
            return hidden ? { ...rest, hidden } : rest
          }),
        ),
    }
  }, [links, loads, addresses, setValue])
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The added layers without those the link names too (the same address, filter and source layers): the link's one stands for both, so a
 * layer is not drawn and listed twice.
 */
export function addedWithoutLinked(
  added: readonly DataLayerConfig[],
  linked: readonly DataLayerConfig[],
): DataLayerConfig[] {
  const ids = new Set(linked.map((layer) => layer.id))
  return added.filter((layer) => !ids.has(linkedLayerId(linkOf(layer))))
}
