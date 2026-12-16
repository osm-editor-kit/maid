import { PhotoIcon } from '@heroicons/react/20/solid'
import { isAutomated } from '@osm-editor-kit/maid-core'
import type { PaletteEntry, PaletteSource } from '@osm-editor-kit/maid-ui'
import { createElement } from 'react'
import { shortLabel } from './custom.ts'
import { layerName, listViewRows } from './eli.ts'
import { listingView, type Listing } from './helpers.ts'
import type { ImageryStoreHook } from './imagery-store.ts'
import { m } from './messages.ts'
import { customValue, NONE, templateOf } from './url.ts'

/**
 * The backgrounds in the command palette: the previous one (to compare two images), none, the saved ones, and those of
 * the view, which are listed when the palette opens and found by typing. A choice goes through the store
 * (`requestBackground`): the URL is written by the map layer, as for a choice in the panel.
 */
export function imageryPalette(
  store: ImageryStoreHook,
  list: (view: ReturnType<typeof listingView>) => Promise<{ items: Listing[] }> = listViewRows,
): PaletteSource {
  let listed: readonly Listing[] = []
  const listeners = new Set<() => void>()
  return {
    id: 'imagery',
    opened: () => {
      const { view } = store.getState()
      // as the panel: no imagery list in an automated browser (AGENTS.md, core rule 1)
      if (view === null || isAutomated()) return
      void list(listingView(view)).then(
        ({ items }) => {
          listed = items.filter((item) => !item.overlay)
          for (const listener of listeners) listener()
        },
        () => {
          // no index: the saved backgrounds are still there
        },
      )
    },
    subscribe: (listener) => {
      listeners.add(listener)
      const stop = store.subscribe(listener)
      return () => {
        listeners.delete(listener)
        stop()
      }
    },
    entries: () => {
      const { custom, previous, shown, actions } = store.getState()
      const entry = (
        value: string,
        label: string,
        more: Partial<PaletteEntry> = {},
      ): PaletteEntry => ({
        id: `imagery:${value}`,
        group: { id: 'imagery', label: m.imagery_background() },
        label,
        keywords: [m.imagery_background(), m.imagery_background({}, { locale: 'en' }), 'imagery'],
        icon: createElement(PhotoIcon),
        on: shown?.background === value,
        stays: true,
        run: () => actions.requestBackground(value),
        ...more,
      })
      const nameOf = (value: string) => {
        if (value === NONE) return m.imagery_palette_none()
        const template = templateOf(value)
        if (template === null) return layerName(value)
        return custom.find((each) => each.template === template)?.name || shortLabel(template)
      }
      return [
        ...(previous !== null && previous !== shown?.background
          ? [
              entry(previous, m.imagery_palette_previous(), {
                // one id whatever it is: "recently used" then swaps the two images each time
                id: 'imagery:previous',
                detail: nameOf(previous),
                on: undefined,
                keywords: [m.imagery_palette_previous({}, { locale: 'en' }), 'swap', 'compare'],
              }),
            ]
          : []),
        entry(NONE, m.imagery_palette_none()),
        ...custom.map((each) =>
          entry(customValue(each.template), each.name || shortLabel(each.template)),
        ),
        // many: found by typing, after the commands of the same word
        ...listed.map((item) => entry(item.id, item.name, { searchOnly: true, weight: 1 })),
      ]
    },
  }
}
