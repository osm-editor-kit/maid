/**
 * The zone lines on the map: registered on `map.content` (index.ts). It draws the segments with a role (network.ts,
 * features.ts) with the layers of layers.ts while the lens is on (shown.ts).
 */
import type { MapContentProps } from '@osm-editor-kit/maid-renderer'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { Layer, Source, useMap, type LayerProps } from 'react-map-gl/maplibre'
import { zoneCollection } from './features.ts'
import { ZONE_LAYERS, ZONE_SOURCE, type ZoneLayer } from './layers.ts'
import { analysisOf, type GraphLike } from './network.ts'
import { useZonesShown } from './shown.ts'

/**
 * The layer of the editor that ours go below: its oneway arrows when they are on, else the labels of lines, else the
 * halo of a selected shape point (as the bicycle infrastructure): the zone colours cover iD's line colours but never a
 * marker, a vertex, a point or a label.
 */
const BEFORE = ['line-oneway', 'label-line', 'highlight-halo-shape']

/**
 * The staging graph of the editor's history and a count of its changes. A load adds to the graph's base in place, so
 * the graph can stay the same object while its data grows: the count tells the memo below that it has to look again.
 */
function useStagingGraph(history: MapContentProps['editor']['history']) {
  const [changes] = useState(() => ({ count: 0 }))
  const subscribe = useCallback(
    (listener: () => void) => {
      const changed = () => {
        changes.count++
        listener()
      }
      const stops = [
        history.on('merge', changed),
        history.on('stagingchange', changed),
        history.on('historyjump', changed),
      ]
      return () => {
        for (const stop of stops) stop()
      }
    },
    [history, changes],
  )
  const count = useSyncExternalStore(subscribe, () => changes.count)
  return { graph: history.staging.graph as unknown as GraphLike, count }
}

/** The layers as react-map-gl takes them (the expressions are checked by the layer tests) */
function toLayerProps(layer: ZoneLayer): LayerProps {
  return layer as unknown as LayerProps
}

/** The zone roles of the loaded roads. Renders nothing while the lens is off. */
export function ZonesOnMap({ editor }: MapContentProps) {
  const shown = useZonesShown()
  const { graph, count } = useStagingGraph(editor.history)
  const { current: map } = useMap()
  const beforeId = map ? BEFORE.find((id) => map.getLayer(id) !== undefined) : undefined
  const data = useMemo(
    () => (shown ? zoneCollection(analysisOf(graph), graph) : null),
    // count: a load grows the graph in place (see useStagingGraph)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [shown, graph, count],
  )
  if (data === null) return null
  return (
    <Source id={ZONE_SOURCE} type="geojson" data={data}>
      {ZONE_LAYERS.map((layer) => (
        <Layer key={layer.id} beforeId={beforeId} {...toLayerProps(layer)} />
      ))}
    </Source>
  )
}
