/**
 * The visible data layers on the map, drawn under the OSM data (`belowOsm`). Only visible layers
 * mount a source, so a hidden layer makes no request.
 */
import { isAutomated, type RemoteFetch, type UrlParamHandle } from '@osm-editor-kit/maid-core'
import type { MapContentProps } from '@osm-editor-kit/maid-renderer'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { gpxAddressOptions } from './add.ts'
import type { DataLayer, DataLayerConfig } from './config.ts'
import { useAddedLayers, useFileLayers, useHiddenIds } from './data-layers-store.ts'
import { layerDraw, layersOf, visibleLayers } from './layers.ts'
import { addedWithoutLinked, useLinkedLayers } from './link.ts'
import { pmtilesLayersOptions } from './pmtiles.ts'
import type { LinkedLayer } from './url.ts'

/**
 * The layer names a PMTiles layer draws, and the format of its tiles. Given in the config, they are used as they are;
 * otherwise they are read from the archive once it is shown. No names while they are being read.
 */
function useTileInfo(layer: DataLayer, send: RemoteFetch) {
  const { url, kind, sourceLayers, encoding } = layer
  const readNames = kind === 'pmtiles' && sourceLayers === undefined
  // a query per archive address; disabled when the names are given or the layer is not a PMTiles one.
  // A failure is the query's error: the panel reads it from the same query (see `useLayerProblems`).
  const read = useQuery({ ...pmtilesLayersOptions(url, send), enabled: readNames })
  if (!readNames) return { sourceLayers, encoding }
  return { sourceLayers: read.data?.sourceLayers, encoding: encoding ?? read.data?.encoding }
}

/**
 * The data of a GPX layer, read from its address (once per address, `gpxAddressOptions`). Undefined for other
 * layers, and for a GPX layer until it is read. A layer that has its data (a file) does not read.
 */
function useGpxData(layer: DataLayer, send: RemoteFetch) {
  const read = useQuery({
    ...gpxAddressOptions(layer.url, send),
    enabled: layer.kind === 'gpx' && layer.data === undefined,
  })
  return read.data
}

function DataLayerDrawing({
  layer,
  beforeId,
  send,
}: {
  layer: DataLayer
  beforeId: string
  send: RemoteFetch
}) {
  const { sourceLayers, encoding } = useTileInfo(layer, send)
  const gpx = useGpxData(layer, send)
  const draw = useMemo(
    () => layerDraw({ ...layer, sourceLayers, encoding, data: layer.data ?? gpx }),
    [layer, sourceLayers, encoding, gpx],
  )
  if (!draw) return null
  return (
    <Source id={draw.sourceId} {...draw.source}>
      {draw.sets
        .flatMap((set) => set.layers)
        .map((spec) => (
          <Layer key={spec.id} {...spec} beforeId={beforeId} />
        ))}
    </Source>
  )
}

/**
 * The map content of the module: draws every visible layer. The protocol the PMTiles layers need is registered by the
 * module's setup (index.ts), before any of them. The layers a link names (`data`) are loaded here, once per address, and
 * drawn with the others.
 */
export function createMapContent(
  config: readonly DataLayerConfig[],
  send: RemoteFetch,
  link: UrlParamHandle<LinkedLayer[]>,
) {
  function DataLayersOnMap({ belowOsm }: MapContentProps) {
    const added = useAddedLayers()
    const files = useFileLayers()
    const hidden = useHiddenIds()
    const linked = useLinkedLayers(link, send, { load: true })
    const layers = useMemo(() => {
      const all = layersOf(config, addedWithoutLinked(added, linked.layers), files, linked.layers)
      // a layer of the link waits until its address is read
      const drawable = all.filter(
        (layer) => layer.origin !== 'link' || linked.ready.includes(layer.id),
      )
      return visibleLayers(drawable, [...hidden, ...linked.hidden], isAutomated())
    }, [added, files, hidden, linked])
    return (
      <>
        {layers.map((layer) => (
          <DataLayerDrawing key={layer.id} layer={layer} beforeId={belowOsm} send={send} />
        ))}
      </>
    )
  }
  return DataLayersOnMap
}
