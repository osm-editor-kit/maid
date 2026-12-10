import { useEffect } from 'react'
import { Layer, useMap } from 'react-map-gl/maplibre'
import { SELECTION_OUTLINE_LAYER_IDS, selectionOutlineLayers } from './layers'

/**
 * The outline of the selected lines, on top of every other layer (layers.ts selectionOutlineLayers). Render it after
 * the module layers. Imperative on purpose: a module draws its layers when its code has loaded, and a layer added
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
      const top = ids.slice(-SELECTION_OUTLINE_LAYER_IDS.length)
      if (top.every((id, i) => id === SELECTION_OUTLINE_LAYER_IDS[i])) return
      for (const id of SELECTION_OUTLINE_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id)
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
