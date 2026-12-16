/**
 * Going to what a search found: a position, a feature on the map, a feature that is loaded first. Shared by the search
 * flyout and the palette.
 */
import { m } from '@osm-editor-kit/maid-i18n'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import { notify } from '@osm-editor-kit/maid-ui'
import { useSelection } from '../selection'
import { useShell } from '../shell-context'
import { findLoaded, type LoadedFeature, MIN_LOADED_QUERY } from './loaded'
import { mapZoomOf, type Position } from './parse'

/** What a search result does */
export function useGoTo() {
  const { engine } = useShell()
  const { select } = useSelection()
  const object = (id: string) => {
    select(id)
    engine.fitTo([id])
  }
  return {
    position: (position: Position) => {
      const { map } = engine
      if (!map) return
      const zoom =
        position.zoom === undefined ? Math.max(map.getZoom(), 17) : mapZoomOf(position.zoom)
      map.easeTo({ center: [position.lon, position.lat], zoom, duration: 400 })
    },
    object,
    /** Loads a feature that is not on the map by its id (iD's loadEntity), then selects and shows it */
    load: (id: string) =>
      void engine.loadEntity(id).then(
        () => object(id),
        (error: unknown) => notify.failed(error),
      ),
  }
}

/** The features on the map whose name or ref has the text, nearest first, with their presets' names */
export function findOnMap(engine: MaidEngine, query: string) {
  if (query.length < MIN_LOADED_QUERY) return []
  const centre = engine.map?.getCenter()
  const hits = findLoaded(entitiesOf(engine.data.all()), query, {
    centre: centre && { lon: centre.lng, lat: centre.lat },
    placeOf: (id) => {
      const at = engine.centreOf(id)
      return at && { lon: at[0], lat: at[1] }
    },
  })
  return hits.map((hit) => ({ ...hit, preset: engine.entity(hit.id)?.preset?.name }))
}

/** "Go to 52.5, 13.4", with the zoom when the text has one */
export function goToLabel(position: Position): string {
  const at = { lat: figure(position.lat), lon: figure(position.lon) }
  return position.zoom === undefined
    ? m.search_go_to(at)
    : m.search_go_to_zoom({ ...at, zoom: figure(position.zoom, 2) })
}

/** A number for a label: up to six decimals, no trailing zeros */
function figure(value: number, digits = 6): string {
  return String(Number(value.toFixed(digits)))
}

/** Every entity of the data, as the loaded-data search reads them: nodes, ways, then relations */
function* entitiesOf(all: {
  nodes: LoadedFeature[]
  ways: LoadedFeature[]
  relations: LoadedFeature[]
}) {
  yield* all.nodes
  yield* all.ways
  yield* all.relations
}
