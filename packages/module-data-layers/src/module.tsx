import { Square3Stack3DIcon } from '@heroicons/react/20/solid'
import { defineModule } from '@osm-editor-kit/maid-core'
import { useUrlParam } from '@osm-editor-kit/maid-core/react'
import { lazyComponent, PANEL_FALLBACK, type PanelSwitchState } from '@osm-editor-kit/maid-ui'
import type { ReactNode } from 'react'
import { checkConfigLayers, type DataLayerConfig } from './config.ts'
import { useAddedLayers, useFileLayers, useHiddenIds } from './data-layers-store.ts'
import { anyLayerShown } from './layers.ts'
import { createMapContent } from './MapLayers.tsx'
import { m } from './messages.ts'
import { registerPmtilesProtocol } from './pmtiles.ts'
import { FORK_DATA_LAYERS, fromIdData, linkedLayerId, parseAsDataLinks, toIdData } from './url.ts'

export type DataLayersOptions = {
  /**
   * Layers the editor's config brings. They are shown first, cannot be removed, and can be hidden.
   * Checked here: a broken one throws with every problem named.
   */
  layers?: DataLayerConfig[]
}

/**
 * The data layers module: other data (GeoJSON, PMTiles, vector tiles) drawn under the OSM data,
 * and a "Data layers" flyout to show, hide, add and remove them. Added layers and what is hidden
 * are stored in the browser under `maid:data-layers`; files are kept until a reload.
 *
 * The URL parameter `data` names remote layers with the options of the panel (name, colour, filter, …), shown while the
 * URL names them (url.ts, link.ts). Its iD name is `gpx`, so iD's GPX links map onto it. A link alone writes nothing to
 * storage.
 */
export function dataLayers(options: DataLayersOptions = {}) {
  const layers = checkConfigLayers(options.layers ?? [])
  return defineModule({
    id: 'data-layers',
    setup(api) {
      // the PMTiles protocol, once per editor, before any pmtiles:// layer is drawn (a map content of this module)
      registerPmtilesProtocol()
      const link = api.urlParam({
        name: 'data',
        parser: parseAsDataLinks,
        options: { history: 'replace' },
        // the alias is the parameter of a fork of iD (`fromIdData`), no name upstream iD has: its links need no case
        // of their own in the shell
        iD: { name: 'gpx', aliases: [FORK_DATA_LAYERS], fromId: fromIdData, toId: toIdData },
      })
      // the map layer reads the PMTiles archives through the editor's fetch, and its query client is the editor's
      const MapContent = createMapContent(layers, api.editor.fetch, link)
      // the form's checks of an address go through the editor's fetch (the `data` gate)
      // the panel's code is a chunk of its own: it loads when the flyout opens (or in idle time after the first view)
      const Panel = lazyComponent(
        () =>
          import('./Panel.tsx').then((panel) => ({
            default: panel.createPanel(layers, api.editor.fetch, link, api.editor),
          })),
        PANEL_FALLBACK,
      )
      function DataLayersSwitch(props: { children: (state: PanelSwitchState) => ReactNode }) {
        const added = useAddedLayers()
        const files = useFileLayers()
        const hidden = useHiddenIds()
        const [links] = useUrlParam(link)
        const linkedIds = (links ?? []).filter((layer) => !layer.hidden).map(linkedLayerId)
        return props.children({
          active: anyLayerShown({ config: layers, added, files }, linkedIds, hidden),
        })
      }
      api.register('map.content', { id: 'data-layers', component: MapContent })
      api.register('topbar.panel', {
        id: 'data-layers',
        label: m.data_layers_label(),
        icon: <Square3Stack3DIcon aria-hidden="true" />,
        component: Panel,
        width: 'w-[28rem]',
        // the button shows when a layer is on; no double-click switch (each layer has its own in the panel)
        switch: DataLayersSwitch,
      })
    },
  })
}
