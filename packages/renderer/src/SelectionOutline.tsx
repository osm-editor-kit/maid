import { useEffect } from 'react'
import { Layer, useMap } from 'react-map-gl/maplibre'
import { SELECTION_OUTLINE_LAYER_IDS, selectionOutlineLayers } from './layers'

/**
 * The helpers (a command's preview while its button is hovered, the focused field's marks, the measuring tape, the
 * guides of the drawing tools) go on top of the outline, so the person sees what a command would do where the selection is (Tobias, 2026-12-12).
 */
export const HELPER_LAYER_PREFIXES = ['preview-', 'field-', 'measure-', 'guides'] as const

/** The layers to keep at the top, in order: the outline, then the helpers that are in the style */
export function topLayerIds(order: readonly string[]): string[] {
  const helpers = order.filter((id) =>
    HELPER_LAYER_PREFIXES.some((prefix) => id.startsWith(prefix)),
  )
  const outline = SELECTION_OUTLINE_LAYER_IDS.filter((id) => order.includes(id))
  return [...outline, ...helpers]
}

/**
 * The outline of the selected lines, on top of every other layer but the helpers (layers.ts selectionOutlineLayers).
 * Render it after the module layers. Imperative on purpose: a module draws its layers when its code has loaded, and a layer added
 * later lands on top of the stack. react-map-gl has no way to keep a layer last, so the outline is moved back to the
 * top whenever the style changes and it is not there.
 */
export function SelectionOutline({ icons }: { icons: boolean }) {
  const { current } = useMap()
  useEffect(() => {
    const map = current?.getMap()
    if (!map) return
    const keepOnTop = () => {
      const ids = map.getLayersOrder()
      const wanted = topLayerIds(ids)
      const top = ids.slice(-wanted.length)
      if (top.every((id, i) => id === wanted[i])) return
      for (const id of wanted) map.moveLayer(id)
    }
    keepOnTop()
    map.on('styledata', keepOnTop)
    return () => {
      map.off('styledata', keepOnTop)
    }
  }, [current])
  return (
    <>
      {selectionOutlineLayers({ icons }).map((layer) => (
        <Layer key={layer.id} {...layer} />
      ))}
    </>
  )
}
