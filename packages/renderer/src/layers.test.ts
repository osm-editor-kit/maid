import { describe, expect, test } from 'bun:test'
import type { LayerSpecification } from 'maplibre-gl'
import {
  ACTIVE_SOURCE,
  activePinIds,
  buildLayers,
  displayOf,
  DETAIL_ZOOM,
  DRAW_ZOOM,
  EDIT_SOURCES,
  interactiveLayerIds,
  type LayerOptions,
  LINE_CENTRE_SOURCES,
  PIN_OUTLINE,
  PIN_ZOOM,
  SELECTION_OUTLINE_LAYER_IDS,
  selectionOutlineLayers,
  PLAQUE_SHADOW,
  SHADOW_PAD,
  SELECT_SOURCES,
  SOURCES,
  VERTEX_ZOOM,
} from './layers'
import {
  CONE_IMAGE,
  CONE_IMAGE_WIDE,
  CONE_PREVIEW_IMAGE,
  CONE_PREVIEW_IMAGE_WIDE,
  CONE_ZOOM,
  PIN_HEAD_ABOVE,
} from './viewfield'

/** The data layers whose selection copies keep their own minzoom */
const DIRECTION = new Set([
  'line-oneway',
  'line-oneway-active',
  'line-two-way',
  'line-two-way-active',
  'line-oneway-centre',
  'line-oneway-centre-active',
  'line-two-way-centre',
  'line-two-way-centre-active',
  'line-sided',
  'area-sided',
])

const options: LayerOptions = {
  dashes: new Map(),
  lat: 52,
  labels: true,
  icons: true,
  pins: 'fit',
  // a line-focused editor, so every data layer is visible (the two-way glyph is hidden without it, test below)
  lineFocus: true,
}

/** The fields the rules are about, read without the library's union type */
type View = {
  id: string
  type: string
  source?: string
  minzoom?: number
  maxzoom?: number
  layout?: { visibility?: string; [key: string]: unknown }
}
const view = (layer: LayerSpecification) => layer as unknown as View

const DATA_SOURCES: string[] = [SOURCES.areas, SOURCES.lines, SOURCES.points, SOURCES.vertices]

/** The layers of the OSM data itself, not their edit or selection copies */
function dataLayers(layers: LayerSpecification[]) {
  return layers.map(view).filter(
    (l) =>
      l.source !== undefined &&
      DATA_SOURCES.includes(l.source) &&
      !/--(edit|select)$/.test(l.id) &&
      // the viewfield cones and the hint dots of vertices have no selection twin (layers.ts coneLayers, vertex-hint)
      !l.id.startsWith('cone-') &&
      l.id !== 'vertex-hint',
  )
}

const twinOf = (layers: LayerSpecification[], id: string) => {
  const found = layers.map(view).find((l) => l.id === `${id}--select`)
  if (!found) throw new Error(`no selection twin for ${id}`)
  return found
}

/** The vertex layers that keep the load zoom (layers.ts floorOf) */
const FROM_DETAIL = new Set([
  'vertex-hint',
  'highlight-halo-vertex',
  'edit-halo-vertex',
  'focus-halo-vertex',
])

describe('zoom floors of the data layers (MapLibre zoom: OSM minus one)', () => {
  test('lines, areas and points draw from OSM 12, symbols from the load zoom, vertices from OSM 18', () => {
    const data = dataLayers(buildLayers(options))
    expect(data.length).toBeGreaterThan(20)
    for (const layer of data) {
      const floor =
        layer.source === SOURCES.vertices && !FROM_DETAIL.has(layer.id)
          ? VERTEX_ZOOM
          : layer.type === 'symbol'
            ? DETAIL_ZOOM
            : DRAW_ZOOM
      expect(layer.minzoom).toBeGreaterThanOrEqual(floor)
    }
  })

  test('below OSM 18 only the nodes with tags are drawn, as small hint dots; the plaques of addresses start there', () => {
    const layers = buildLayers(options)
    const layer = (id: string) => {
      const found = layers.find((l) => l.id === id)
      if (!found) throw new Error(`no layer ${id}`)
      return found as LayerSpecification & { paint: Record<string, unknown>; filter?: unknown }
    }
    const hint = layer('vertex-hint')
    expect([hint.minzoom, hint.maxzoom]).toEqual([DETAIL_ZOOM, VERTEX_ZOOM])
    expect(hint.filter).toEqual(['==', ['get', 't'], 1])
    expect(layer('vertex').minzoom).toBe(VERTEX_ZOOM)
    // a selected vertex is drawn whole by the twin of `vertex`, an edited one keeps its mark around the hint
    expect(layers.some((l) => l.id === 'vertex-hint--select')).toBe(false)
    expect(layer('edit-halo-vertex').minzoom).toBe(DETAIL_ZOOM)
    expect(layer('point-address').minzoom).toBe(VERTEX_ZOOM)
    const radius = layer('point-dot').paint['circle-radius']
    expect(radius).toEqual(['step', ['zoom'], 1.5, VERTEX_ZOOM, 3])
  })

  test('the floors are OSM 12, OSM 16 and OSM 18', () => {
    expect(DRAW_ZOOM).toBe(11)
    expect(DETAIL_ZOOM).toBe(15)
    expect(VERTEX_ZOOM).toBe(17)
  })

  test('a layer keeps its own minzoom where that is higher (oneway arrows stay at OSM 16)', () => {
    const oneway = view(buildLayers(options).find((l) => view(l).id === 'line-oneway')!)
    expect(oneway.minzoom).toBe(15)
  })

  test('the selection copies of the direction markers start at OSM 16 too', () => {
    const layers = buildLayers(options).map(view)
    for (const id of ['line-oneway--select', 'line-sided--select', 'area-sided--select'])
      expect(layers.find((l) => l.id === id)?.minzoom).toBe(15)
  })

  test('the highlight layers of the selection and the tools are not floored', () => {
    const layers = buildLayers(options).map(view)
    expect(layers.find((l) => l.id === 'highlight-halo-shape')?.minzoom).toBeUndefined()
  })
})

describe('the glyph in the middle of a line', () => {
  test('the spaced glyphs leave a line shorter than two spacings to the glyph in its middle', () => {
    const layers = buildLayers(options).map(view) as unknown as { id: string; filter?: unknown[] }[]
    const twoWay = layers.find((l) => l.id === 'line-two-way')!.filter!
    expect(twoWay[0]).toBe('step')
    // at MapLibre zoom 19 (OSM 20) a pixel is about 0.09 m at 52°, so the line needs 2 × 96 px ≈ 17.7 m
    const at19 = twoWay[twoWay.indexOf(19) + 1] as unknown[]
    const length = (at19[2] as unknown[])[2] as number
    expect(length).toBeGreaterThan(17)
    expect(length).toBeLessThan(18.5)
    expect(layers.find((l) => l.id === 'line-two-way-centre')!.filter).toEqual([
      'all', ['!', ['has', 'ow']], ['any', ['has', 'tr'], ['has', 'mo']],
    ]) // prettier-ignore
  })

  test('every symbol layer has a spacing MapLibre accepts (at least 1): a layer under it is never added', () => {
    for (const layer of buildLayers(options).map(view)) {
      const spacing = layer.layout?.['symbol-spacing']
      if (typeof spacing === 'number') expect([layer.id, spacing >= 1]).toEqual([layer.id, true])
    }
  })
})

describe('the selection below the floor', () => {
  test('every data layer has a twin on the selection source that stops where the data starts', () => {
    const layers = buildLayers(options)
    const selectOf: Record<string, string> = {
      [SOURCES.areas]: SELECT_SOURCES.areas,
      [SOURCES.lines]: SELECT_SOURCES.lines,
      [SOURCES.points]: SELECT_SOURCES.points,
      [SOURCES.vertices]: SELECT_SOURCES.vertices,
    }
    for (const layer of dataLayers(layers)) {
      const twin = twinOf(layers, layer.id)
      expect(twin.source).toBe(selectOf[layer.source ?? ''])
      // no floor; the direction markers keep their own OSM 16 (test above)
      expect(twin.minzoom).toBe(DIRECTION.has(layer.id) ? 15 : undefined)
      // up to the data's floor: above it the data draws the selection
      expect(twin.maxzoom).toBeLessThanOrEqual(layer.minzoom ?? 0)
      if (layer.maxzoom !== undefined) expect(twin.maxzoom).toBeLessThanOrEqual(layer.maxzoom)
    }
  })

  test('the twin of a point dot stops at OSM 12, not at its own pin zoom', () => {
    const layers = buildLayers(options)
    const dot = twinOf(layers, 'point-dot')
    expect(dot.maxzoom).toBe(DRAW_ZOOM)
  })

  test('the twin of an icon on a vertex stops at the vertex floor', () => {
    const layers = buildLayers(options)
    expect(twinOf(layers, 'vertex-icon').maxzoom).toBe(VERTEX_ZOOM)
  })

  test('the twin of an edited layer is on the same selection source, not the edit one', () => {
    const layers = buildLayers(options)
    const edit = layers.map(view).find((l) => l.id === 'vertex--edit')
    expect(edit?.source).toBe(EDIT_SOURCES.vertices)
    expect(twinOf(layers, 'vertex').source).toBe(SELECT_SOURCES.vertices)
  })

  test('the edit copies start at the same zoom as their layer', () => {
    const layers = buildLayers(options).map(view)
    for (const layer of layers.filter((l) => l.id.endsWith('--edit'))) {
      const original = layers.find((l) => l.id === layer.id.replace(/--edit$/, ''))
      expect(layer.minzoom).toBe(original?.minzoom)
    }
  })

  test('the selection copies are interactive, so the selection can be picked below the floor', () => {
    const ids = interactiveLayerIds(buildLayers(options))
    expect(ids).toContain('vertex--select')
    expect(ids).toContain('point-dot--select')
    expect(ids).toContain('area-fill-partial--select')
  })
})

describe('show only the selection', () => {
  const only = { ...options, selectionOnly: true }

  test('hides every data layer and its edit copy at any zoom', () => {
    for (const layer of buildLayers(only).map(view)) {
      const isData = layer.source !== undefined && DATA_SOURCES.includes(layer.source)
      if (isData && !layer.id.endsWith('--select')) expect(layer.layout?.visibility).toBe('none')
    }
  })

  test('draws the selection copies at every zoom their layer has, without a floor', () => {
    const layers = buildLayers(only)
    for (const layer of dataLayers(layers)) {
      const twin = twinOf(layers, layer.id)
      expect(twin.minzoom).toBe(DIRECTION.has(layer.id) ? 15 : undefined)
      // its own bound, or MapLibre's maximum: always set, so that a toggle back can set it again
      expect(twin.maxzoom).toBe(layer.maxzoom ?? 24)
    }
  })

  test('leaves the highlight layers visible', () => {
    const layers = buildLayers(only).map(view)
    expect(layers.find((l) => l.id === 'highlight-halo-shape')?.layout?.visibility).toBeUndefined()
  })

  test('is off by default: the data layers are visible', () => {
    // the edit halos are hidden by the display (see the display tests), not by this switch
    const data = dataLayers(buildLayers(options)).filter((l) => !l.id.startsWith('edit-halo'))
    for (const layer of data) expect(layer.layout?.visibility ?? 'visible').toBe('visible')
  })
})

describe('the layer list', () => {
  test('ids are unique', () => {
    const ids = buildLayers(options)
      .map(view)
      .map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the active pin (the hovered and selected points)', () => {
  const active = (layers: LayerSpecification[]) => {
    const found = layers.find((l) => l.id === 'active-point-pin')
    if (!found) throw new Error('no active-point-pin layer')
    return found as unknown as {
      source: string
      minzoom?: number
      filter: unknown
      paint?: unknown
      layout: { 'icon-image': unknown }
    }
  }

  test('draws from its own source, which holds only the hovered and selected points', () => {
    const layer = active(buildLayers(options))
    expect(layer.source).toBe(ACTIVE_SOURCE)
    expect(ACTIVE_SOURCE).not.toBe(SOURCES.points)
    expect(layer.filter).toEqual(['!', ['has', 'addr']])
    expect(layer.layout['icon-image']).toEqual([
      'concat',
      'pin-',
      ['coalesce', ['get', 'icon'], 'none'],
    ])
  })

  test('needs no feature state: no opacity from hover or selection, so no pin is requested for the others', () => {
    const layer = active(buildLayers(options))
    expect(layer.paint).toBeUndefined()
    expect(JSON.stringify(layer)).not.toContain('feature-state')
  })

  test('starts at the symbol floor, as before (below it the selected pins are the point-pin twin)', () => {
    const layer = active(buildLayers(options))
    expect(layer.minzoom).toBe(DETAIL_ZOOM)
    expect(layer.minzoom).toBe(15)
  })

  test('has no edit or selection twin: the source holds the copies the engine keeps current', () => {
    const ids = buildLayers(options).map((l) => l.id)
    expect(ids).not.toContain('active-point-pin--edit')
    expect(ids).not.toContain('active-point-pin--select')
  })

  test('is not picked: a pin never takes a press from the point under it, as before', () => {
    expect(interactiveLayerIds(buildLayers(options))).not.toContain('active-point-pin')
  })

  test('is hidden with the data in selection-only mode, where the selection pins are the twin of point-pin', () => {
    const layers = buildLayers({ ...options, selectionOnly: true })
    expect(active(layers).layout).toMatchObject({ visibility: 'none' })
    // the selected pins are drawn by the twin on the selection source, at every zoom
    expect(twinOf(layers, 'point-pin').layout?.visibility).toBeUndefined()
  })

  test('without icons there is no active pin layer', () => {
    const ids = buildLayers({ ...options, icons: false }).map((l) => l.id)
    expect(ids).not.toContain('active-point-pin')
  })
})

describe('the shadows of the hovered and selected pins and plaques (as iD)', () => {
  const byId = (layers: LayerSpecification[], id: string) => {
    const found = layers.find((l) => l.id === id)
    if (!found) throw new Error(`no ${id} layer`)
    return found as unknown as {
      source: string
      minzoom?: number
      maxzoom?: number
      filter: unknown
      paint: Record<string, unknown>
      layout: Record<string, unknown>
    }
  }

  test('the plaque shadow fits the house number, under the plaque, and takes no room', () => {
    const layers = buildLayers(options)
    const ids = layers.map((l) => l.id)
    const shadow = byId(layers, 'highlight-shadow-plaque')
    expect(shadow.source).toBe(ACTIVE_SOURCE)
    expect(shadow.layout['icon-image']).toBe(PLAQUE_SHADOW)
    expect(shadow.layout['icon-text-fit']).toBe('both')
    expect(shadow.layout['icon-ignore-placement']).toBe(true)
    expect(shadow.layout['text-ignore-placement']).toBe(true)
    expect(shadow.paint['text-opacity']).toBe(0)
    expect(ids.indexOf('highlight-shadow-plaque')).toBeLessThan(ids.indexOf('point-address'))
  })

  test('below the floor and in selection-only mode the plaque shadow is drawn on the selection source, at full strength', () => {
    expect(buildLayers(options).some((l) => l.id === 'highlight-shadow-pin--select')).toBe(false)
    for (const id of ['highlight-shadow-plaque']) {
      const twin = byId(buildLayers(options), `${id}--select`)
      expect(twin.source).toBe(SELECT_SOURCES.points)
      expect(twin.maxzoom).toBe(DETAIL_ZOOM)
      expect(twin.paint['icon-opacity']).toBe(0.7)
      const only = byId(buildLayers({ ...options, selectionOnly: true }), `${id}--select`)
      expect(only.layout.visibility).toBeUndefined()
      expect(byId(buildLayers({ ...options, selectionOnly: true }), id).layout.visibility).toBe(
        'none',
      )
    }
  })

  test('the circle under a point is left to the dots: a pin and a plaque have their own shadow', () => {
    const plaque = ['all', ['has', 'addr'], ['!=', ['get', 'addr'], '']]
    expect(byId(buildLayers(options), 'highlight-halo-points').filter).toEqual([
      'all',
      ['has', 'addr'],
      ['!', plaque],
    ])
    expect(byId(buildLayers({ ...options, icons: false }), 'highlight-halo-points').filter).toEqual(
      ['!', plaque],
    )
  })

  test('a hovered or selected plaque is always drawn above the others, so its shadow is never empty', () => {
    const layers = buildLayers(options)
    const ids = layers.map((l) => l.id)
    const active = byId(layers, 'active-point-address')
    expect(active.source).toBe(ACTIVE_SOURCE)
    expect(active.layout['icon-allow-overlap']).toBe(true)
    expect(active.layout['text-allow-overlap']).toBe(true)
    expect(active.layout['icon-image']).toBe(byId(layers, 'point-address').layout['icon-image'])
    expect(ids.indexOf('active-point-address')).toBeGreaterThan(ids.indexOf('point-address'))
  })
})

describe('the outline of the selection, on top', () => {
  test('rings lines, bands areas outside their edge, rings vertices, dots and pin heads', () => {
    const layers = selectionOutlineLayers({ icons: true }).map(
      (l) => l as unknown as View & { paint?: Record<string, unknown> },
    )
    expect(layers.map((l) => l.id)).toEqual([...SELECTION_OUTLINE_LAYER_IDS])
    const area = layers.find((l) => l.id === 'selection-outline-area')!
    expect(area.paint?.['line-offset']).toBeGreaterThan(0)
    expect(area.layout?.['line-join']).toBe('miter')
    // the pin's outline follows the pin, from the active source that holds the hovered and selected pins
    const pin = layers.find((l) => l.id === 'selection-outline-pin')!
    // with icons a hovered or selected point shows its pin at every zoom (active-point-pin): the pin's outline, no dot ring
    expect(pin.minzoom).toBeUndefined()
    expect(pin.layout?.visibility).toBe('visible')
    expect(layers.find((l) => l.id === 'selection-outline-dot')!.layout?.visibility).toBe('none')
    const plain = selectionOutlineLayers({ icons: false })
    expect(plain.find((l) => l.id === 'selection-outline-pin')!.layout?.visibility).toBe('none')
    expect(plain.find((l) => l.id === 'selection-outline-dot')!.layout).toBeUndefined()
    expect(pin.source).toBe(ACTIVE_SOURCE)
    expect(pin.layout?.['icon-image']).toBe(PIN_OUTLINE)
    expect(pin.layout?.['icon-offset']).toEqual([0, SHADOW_PAD])
    expect(buildLayers(options).some((l) => l.id === 'highlight-shadow-pin')).toBe(false)
  })

  test('a hover has the selection outline, fainter: one shape at one place', () => {
    const fainter = '["case",["boolean",["get","hover"],false],'
    for (const id of SELECTION_OUTLINE_LAYER_IDS.filter((l) => l !== 'selection-outline-pin')) {
      const layer = selectionOutlineLayers({ icons: true }).find((l) => l.id === id)!
      expect(JSON.stringify(layer)).toContain(fainter)
    }
  })

  test('the halos under the data show related only, not the hover or the selection', () => {
    for (const id of [
      'highlight-halo',
      'highlight-halo-areas',
      'highlight-halo-vertex',
      'highlight-halo-points',
    ]) {
      const layer = buildLayers(options).find((l) => l.id === id)!
      expect(JSON.stringify(layer)).toContain('["boolean",["feature-state","selected"],false],0,')
      expect(JSON.stringify(layer)).toContain('["boolean",["feature-state","hover"],false],0,')
    }
  })
})

describe('activePinIds', () => {
  test('the hovered node and the selected nodes, each once', () => {
    expect(activePinIds('n1', ['n2', 'n1'])).toEqual(['n1', 'n2'])
    expect(activePinIds(null, ['n3'])).toEqual(['n3'])
    expect(activePinIds('n4', [])).toEqual(['n4'])
  })

  test('nothing when nothing is hovered or selected', () => {
    expect(activePinIds(null, [])).toEqual([])
  })

  test('ways and relations have no pin', () => {
    expect(activePinIds('w5', ['r6', 'w7'])).toEqual([])
    expect(activePinIds('w5', ['r6', 'n8'])).toEqual(['n8'])
  })
})

describe('the pin zoom (PIN_ZOOM = 18: the dot below, the pin from 18)', () => {
  test('the pin layer starts at PIN_ZOOM, an integer, so its tiles are laid out from that zoom only', () => {
    expect(PIN_ZOOM).toBe(18)
    expect(Number.isInteger(PIN_ZOOM)).toBe(true)
    const pin = buildLayers(options)
      .map(view)
      .find((l) => l.id === 'point-pin')
    expect(pin?.minzoom).toBe(PIN_ZOOM)
  })

  test('the dot is drawn up to PIN_ZOOM, so between 17 and 18 a point is a dot as before 17.5', () => {
    const dot = buildLayers(options)
      .map(view)
      .find((l) => l.id === 'point-dot')
    expect(dot?.maxzoom).toBe(PIN_ZOOM)
  })

  test('with pins: all, the pin layer has no zoom range and the dot is hidden at every zoom with icons', () => {
    const layers = buildLayers({ ...options, pins: 'all' }).map(view)
    expect(layers.find((l) => l.id === 'point-pin')?.minzoom).toBe(DETAIL_ZOOM)
    expect(layers.find((l) => l.id === 'point-dot')?.maxzoom).toBe(0.1)
  })

  test('the active pin and the selection pin keep their own zoom: they do not start at PIN_ZOOM', () => {
    const layers = buildLayers(options).map(view)
    expect(layers.find((l) => l.id === 'active-point-pin')?.minzoom).toBe(DETAIL_ZOOM)
    expect(layers.find((l) => l.id === 'point-pin--select')?.maxzoom).toBe(DETAIL_ZOOM)
  })
})

describe('the selection twins when nothing is selected (selectTwins)', () => {
  // the edit halos' twins are hidden by the display (the look shows no edits), not by the selection: left out here
  const selectTwinIds = (layers: LayerSpecification[]) =>
    layers
      .map(view)
      .filter((l) => l.id.endsWith('--select') && !l.id.startsWith('edit-halo'))
      .map((l) => l.id)
  const hidden = (layers: LayerSpecification[], id: string) =>
    view(layers.find((l) => view(l).id === id)!).layout?.visibility === 'none'

  test('by default every selection twin is shown, as before', () => {
    const layers = buildLayers(options)
    expect(selectTwinIds(layers).length).toBeGreaterThan(20)
    for (const id of selectTwinIds(layers)) expect(hidden(layers, id)).toBe(false)
  })

  test('with nothing selected the twins are hidden, and so is nothing else', () => {
    const layers = buildLayers({ ...options, selectTwins: false })
    const twins = selectTwinIds(layers)
    expect(twins.length).toBeGreaterThan(20)
    for (const id of twins) expect(hidden(layers, id)).toBe(true)
    // the data, its edit copies and the highlight layers are as they are with a selection
    const shown = buildLayers(options)
    expect(layers.map(view).map((l) => l.id)).toEqual(shown.map(view).map((l) => l.id))
    for (const layer of layers.map(view).filter((l) => !l.id.endsWith('--select')))
      expect(layer.layout?.visibility).toBe(
        shown.map(view).find((l) => l.id === layer.id)?.layout?.visibility,
      )
  })

  test('a hidden twin keeps its zoom range, so it is also shown with the right floor when a selection comes', () => {
    const shown = buildLayers(options)
    const hiddenList = buildLayers({ ...options, selectTwins: false })
    for (const id of selectTwinIds(shown))
      expect(view(hiddenList.find((l) => view(l).id === id)!).maxzoom).toBe(
        view(shown.find((l) => view(l).id === id)!).maxzoom,
      )
  })

  test('with selectionOnly the twins are shown whatever selectTwins says (the data is hidden)', () => {
    const layers = buildLayers({ ...options, selectionOnly: true, selectTwins: false })
    for (const id of selectTwinIds(layers)) expect(hidden(layers, id)).toBe(false)
  })

  test('the ids are the same in every state and unique', () => {
    const states = [
      options,
      { ...options, selectTwins: false },
      { ...options, selectionOnly: true },
      { ...options, selectTwins: true, selectionOnly: true },
    ]
    const lists = states.map((o) => buildLayers(o).map((l) => view(l).id))
    const first = lists[0] ?? []
    for (const list of lists) {
      expect(new Set(list).size).toBe(list.length)
      expect(list).toEqual(first)
    }
  })

  test('the interactive layers are the same in every state: a hidden twin is picked only when it is shown', () => {
    const ids = interactiveLayerIds(buildLayers({ ...options, selectTwins: false }))
    expect(ids).toEqual(interactiveLayerIds(buildLayers(options)))
    expect(ids).toContain('vertex--select')
    expect(ids).toContain('point-dot--select')
  })

  test('the twins are shown again when the selection comes back', () => {
    const layers = buildLayers({ ...options, selectTwins: true })
    for (const id of selectTwinIds(layers)) expect(hidden(layers, id)).toBe(false)
  })
})

describe('the viewfield cones', () => {
  test('one layer per slot on the vertex and the point source, from the cone zoom, with no selection twin', () => {
    const layers = buildLayers(options).map(view)
    const cones = layers.filter((l) => l.id.startsWith('cone-'))
    expect(cones.map((l) => l.id).sort()).toEqual([
      'cone-p0',
      'cone-p0--edit',
      'cone-p1',
      'cone-p1--edit',
      'cone-v0',
      'cone-v0--edit',
      'cone-v1',
      'cone-v1--edit',
    ])
    for (const layer of cones) expect(layer.minzoom).toBe(CONE_ZOOM)
    expect(layers.some((l) => l.id === 'cone-v0--select' || l.id === 'cone-p0--select')).toBe(false)
  })

  test('each cone layer turns its image by the bearing of its own slot and is not interactive', () => {
    const layers = buildLayers(options)
    const cone = layers.find((l) => l.id === 'cone-p1') as unknown as {
      filter: unknown
      layout: Record<string, unknown>
    }
    expect(cone.filter).toEqual(['has', 'd1'])
    expect(cone.layout['icon-rotate']).toEqual(['get', 'd1'])
    expect(cone.layout['icon-rotation-alignment']).toBe('map')
    expect(interactiveLayerIds(layers).some((id) => id.startsWith('cone-'))).toBe(false)
  })

  test('a cone comes out from under its node: a wider gap for a disc with an icon, and out of the head of a pin', () => {
    const cone = (opts: LayerOptions, id: string) =>
      buildLayers(opts).find((l) => l.id === id) as unknown as {
        layout: Record<string, unknown>
        paint?: Record<string, unknown>
      }
    expect(cone(options, 'cone-v0').layout['icon-image']).toEqual([
      'case',
      ['has', 'icon'],
      CONE_IMAGE_WIDE,
      CONE_IMAGE,
    ])
    // a dot below the pin zoom, a pin from there: the cone turns about the pin's head, up on the screen
    const point = cone(options, 'cone-p0')
    expect(point.layout['icon-image']).toEqual([
      'step',
      ['zoom'],
      CONE_IMAGE,
      PIN_ZOOM,
      CONE_IMAGE_WIDE,
    ])
    expect(point.paint?.['icon-translate']).toEqual([
      'step',
      ['zoom'],
      ['literal', [0, 0]],
      PIN_ZOOM,
      ['literal', [0, -PIN_HEAD_ABOVE]],
    ])
    expect(point.paint?.['icon-translate-anchor']).toBe('viewport')
    // pins at every zoom, and no pins without icons
    expect(cone({ ...options, pins: 'all' }, 'cone-p0').layout['icon-image']).toBe(CONE_IMAGE_WIDE)
    const noIcons = cone({ ...options, icons: false }, 'cone-p0')
    expect(noIcons.layout['icon-image']).toBe(CONE_IMAGE)
    expect(noIcons.paint?.['icon-translate']).toBeUndefined()
  })

  test('the cones are drawn after the lines and before the vertices and points', () => {
    const ids = buildLayers(options).map((l) => l.id)
    const at = (id: string) => ids.indexOf(id)
    expect(at('cone-v0')).toBeGreaterThan(at('area-stroke'))
    expect(at('cone-v0')).toBeLessThan(at('vertex'))
    expect(at('cone-p0')).toBeLessThan(at('point-dot'))
  })
})

describe('the cone preview of a field button', () => {
  type Cone = {
    source?: string
    minzoom?: number
    filter: unknown
    layout: Record<string, unknown>
    paint?: Record<string, unknown>
  }
  const cone = (opts: LayerOptions, id: string) =>
    buildLayers(opts).find((l) => l.id === id) as unknown as Cone

  test('one layer per slot for a vertex and a point, on the highlight source, from every zoom, above the real cones', () => {
    const layers = buildLayers(options)
    const ids = layers.map((l) => l.id)
    const previews = ids.filter((id) => id.startsWith('field-cone-'))
    expect(previews.sort()).toEqual([
      'field-cone-p0',
      'field-cone-p1',
      'field-cone-v0',
      'field-cone-v1',
    ])
    for (const id of previews) {
      expect(cone(options, id).source).toBe(SOURCES.highlight)
      expect(cone(options, id).minzoom).toBeUndefined()
      expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('cone-v0'))
    }
    expect(interactiveLayerIds(layers).some((id) => id.startsWith('field-cone-'))).toBe(false)
  })

  test('each layer turns the preview image by the bearing of its slot', () => {
    const layer = cone(options, 'field-cone-v1')
    expect(layer.filter).toEqual([
      'all',
      ['==', ['get', 'state'], 'field-cone'],
      ['==', ['get', 'kind'], 'vertex'],
      ['has', 'd1'],
    ])
    expect(layer.layout['icon-rotate']).toEqual(['get', 'd1'])
    expect(layer.layout['icon-rotation-alignment']).toBe('map')
  })

  test('a preview comes out from under its node as the real cone does', () => {
    expect(cone(options, 'field-cone-v0').layout['icon-image']).toBe(CONE_PREVIEW_IMAGE_WIDE)
    expect(cone({ ...options, icons: false }, 'field-cone-v0').layout['icon-image']).toBe(
      CONE_PREVIEW_IMAGE,
    )
    const point = cone(options, 'field-cone-p0')
    expect(point.layout['icon-image']).toEqual([
      'step',
      ['zoom'],
      CONE_PREVIEW_IMAGE,
      PIN_ZOOM,
      CONE_PREVIEW_IMAGE_WIDE,
    ])
    expect(point.paint?.['icon-translate']).toEqual([
      'step',
      ['zoom'],
      ['literal', [0, 0]],
      PIN_ZOOM,
      ['literal', [0, -PIN_HEAD_ABOVE]],
    ])
    expect(cone({ ...options, pins: 'all' }, 'field-cone-p0').layout['icon-image']).toBe(
      CONE_PREVIEW_IMAGE_WIDE,
    )
    const noIcons = cone({ ...options, icons: false }, 'field-cone-p0')
    expect(noIcons.layout['icon-image']).toBe(CONE_PREVIEW_IMAGE)
    expect(noIcons.paint?.['icon-translate']).toBeUndefined()
  })
})

describe('display: the wireframe and the changes in colour (iD)', () => {
  const ids = (layers: LayerSpecification[]) => layers.map((l) => l.id)
  const byId = (layers: LayerSpecification[], id: string) =>
    layers.find((l) => l.id === id) as unknown as
      | {
          paint?: Record<string, unknown>
          layout?: { visibility?: string }
          filter?: unknown
          source?: string
        }
      | undefined
  // the layers stay in the list in every display (a layer added later would be drawn on top): hidden by visibility
  const visible = (layers: LayerSpecification[], id: string) =>
    (byId(layers, id)?.layout?.visibility ?? 'visible') === 'visible'

  test('the look shows the area band and the casings; the wireframe hides them, and keeps them in the list', () => {
    const look = buildLayers(options)
    expect(visible(look, 'area-fill-partial')).toBe(true)
    expect(visible(look, 'line-casing-0')).toBe(true)
    const wire = buildLayers({ ...options, display: 'wireframe' })
    expect(visible(wire, 'area-fill-partial')).toBe(false)
    expect(visible(wire, 'line-casing-0')).toBe(false)
    expect(ids(wire)).toContain('area-fill-partial')
  })

  test('the wireframe strokes are 1.5px (1px read-only) at three quarters opacity, and it hides the direction markers', () => {
    const wire = buildLayers({ ...options, display: 'wireframe' })
    const stroke = byId(wire, 'line-stroke-0')
    const width = ['case', ['has', 'ro'], 1, 1.5]
    expect(stroke?.paint?.['line-width']).toEqual(width)
    // the opacity is wrapped by the edit copy's rule (0 while the feature is being edited), so read it as text
    expect(JSON.stringify(stroke?.paint?.['line-opacity'])).toContain('0.75')
    expect(byId(wire, 'area-stroke')?.paint?.['line-width']).toEqual(width)
    expect(JSON.stringify(byId(wire, 'area-stroke')?.paint?.['line-opacity'])).toContain('0.75')
    expect(visible(wire, 'line-oneway')).toBe(false)
    expect(visible(wire, 'area-sided')).toBe(false)
    expect(visible(buildLayers(options), 'line-oneway')).toBe(true)
  })

  test('the two-way glyph at rest is shown in a line-focused editor only', () => {
    expect(visible(buildLayers({ ...options, lineFocus: false }), 'line-two-way')).toBe(false)
    expect(visible(buildLayers(options), 'line-two-way')).toBe(true)
  })

  test('hover and selection fade the rest glyph into the active one, on the same anchors (ADR 0017)', () => {
    const layers = buildLayers(options) as unknown as {
      id: string
      source?: string
      filter?: unknown
      layout?: Record<string, unknown>
      paint?: Record<string, unknown>
    }[]
    const get = (id: string) => layers.find((l) => l.id === id)!
    for (const [rest, active] of [
      ['line-oneway', 'line-oneway-active'],
      ['line-two-way', 'line-two-way-active'],
      ['line-oneway-centre', 'line-oneway-centre-active'],
      ['line-two-way-centre', 'line-two-way-centre-active'],
    ] as const) {
      // the same lines, spacing and size: MapLibre puts both on the same anchors
      expect(get(active).source).toBe(get(rest).source)
      expect(get(active).layout?.['symbol-spacing']).toBe(get(rest).layout?.['symbol-spacing'])
      expect(get(active).layout?.['icon-size']).toEqual(get(rest).layout?.['icon-size'])
      expect(JSON.stringify(get(rest).paint?.['icon-opacity'])).toContain('"feature-state","hover"')
      expect(JSON.stringify(get(active).paint?.['icon-opacity'])).toContain(
        '"feature-state","selected"',
      )
    }
  })

  test('every line has one glyph in its middle, drawn whatever else is there; the spaced ones give way to it', () => {
    const layers = buildLayers(options).map(view)
    const at = (id: string) => layers.findIndex((l) => l.id === id)
    for (const id of [
      'line-oneway-centre',
      'line-oneway-centre-active',
      'line-two-way-centre',
      'line-two-way-centre-active',
    ]) {
      const centre = layers[at(id)]!
      // one point per way (line-centre.ts), not `line-center`, which places one per tile piece of a line
      expect(centre.source).toBe(LINE_CENTRE_SOURCES.base)
      expect(centre.layout?.['symbol-placement']).toBe('point')
      expect(centre.layout?.['icon-rotate']).toEqual(['get', 'br'])
      expect(centre.layout?.['icon-rotation-alignment']).toBe('map')
      expect(centre.layout?.['icon-allow-overlap']).toBe(true)
      // the rest glyph is in the collision index, so the spaced glyphs keep clear of it; the active one is invisible at
      // rest and takes no room, so it never knocks out the glyphs of other lines
      expect(centre.layout?.['icon-ignore-placement']).toBe(id.endsWith('-active'))
    }
    // placed first: above the spaced layers
    expect(at('line-oneway-centre')).toBeGreaterThan(at('line-two-way-active'))
    // with their edit and selection twins on the centre twins
    expect(layers.find((l) => l.id === 'line-oneway-centre--edit')?.source).toBe(
      LINE_CENTRE_SOURCES.live,
    )
    expect(layers.find((l) => l.id === 'line-oneway-centre--select')?.source).toBe(
      LINE_CENTRE_SOURCES.select,
    )
  })

  test('the sign of a lens: one near the middle of its line, spaced ones that give way to it, also in the wireframe', () => {
    const layers = buildLayers(options).map(view)
    const at = (id: string) => layers.findIndex((l) => l.id === id)
    const centre = layers[at('line-mark-centre')]!
    expect(centre.source).toBe(LINE_CENTRE_SOURCES.base)
    expect(centre.layout?.['icon-allow-overlap']).toBe(true)
    // MapLibre places the higher layers first: sign and glyph in the middle, then spaced signs, then spaced glyphs
    expect(at('line-mark-centre')).toBeGreaterThan(at('line-mark'))
    expect(at('line-oneway-centre')).toBeGreaterThan(at('line-mark'))
    expect(at('line-mark')).toBeGreaterThan(at('line-two-way-active'))
    expect(layers[at('line-mark')]!.layout?.['icon-allow-overlap']).toBe(false)
    expect(visible(buildLayers({ ...options, display: 'wireframe' }), 'line-mark-centre')).toBe(
      true,
    )
  })

  test('the glyphs never cover a vertex: symbols that keep-out squares on the vertices push away', () => {
    const layers = buildLayers(options).map(view)
    const at = (id: string) => layers.findIndex((l) => l.id === id)
    for (const id of [
      'line-oneway',
      'line-oneway-active',
      'line-two-way',
      'line-two-way-active',
      'line-sided',
      'area-sided',
    ]) {
      const arrow = layers[at(id)]!
      expect(arrow.type).toBe('symbol')
      // dropped where something is placed, blocking nothing themselves
      expect(arrow.layout?.['icon-allow-overlap']).toBe(false)
      expect(arrow.layout?.['icon-ignore-placement']).toBe(true)
      // MapLibre places the higher layers first: the keep-out squares before the arrows
      expect(at('arrow-keepout-vertex')).toBeGreaterThan(at(id))
      expect(at('arrow-keepout-shape')).toBeGreaterThan(at(id))
    }
    // the labels are placed before the squares, so these do not move them
    expect(at('label-line')).toBeGreaterThan(at('arrow-keepout-vertex'))
    // on the edit source too: a dragged vertex pushes the arrows of its ways away
    for (const id of ['line-oneway--edit', 'line-sided--edit', 'area-sided--edit'])
      expect(at('arrow-keepout-vertex--edit')).toBeGreaterThan(at(id))
    expect(interactiveLayerIds(buildLayers(options)).some((id) => id.includes('keepout'))).toBe(
      false,
    )
  })

  test('the wireframe keeps the points and the vertices', () => {
    const wire = buildLayers({ ...options, display: 'wireframe' })
    expect(visible(wire, 'vertex')).toBe(true)
    expect(visible(wire, 'point-dot')).toBe(true)
  })

  test('the changes in colour draw a halo under the edited features, in the colour of their edit', () => {
    expect(visible(buildLayers(options), 'edit-halo')).toBe(false)
    const edits = buildLayers({ ...options, display: 'edits' })
    const halo = byId(edits, 'edit-halo')
    expect(halo?.source).toBe(SOURCES.lines)
    expect(halo?.filter).toEqual(['has', 'ed'])
    expect(JSON.stringify(halo?.paint)).toContain('#85ff67')
    expect(JSON.stringify(halo?.paint)).toContain('#fcde5a')
    expect(visible(edits, 'edit-halo')).toBe(true)
    expect(visible(edits, 'edit-halo-areas')).toBe(true)
    expect(visible(edits, 'edit-halo-vertex')).toBe(true)
    expect(visible(edits, 'edit-halo-points')).toBe(true)
  })

  test('the edit halos have their selection and edit copies, as the layers they sit under', () => {
    const edits = ids(buildLayers({ ...options, display: 'edits' }))
    expect(edits).toContain('edit-halo--select')
    expect(edits).toContain('edit-halo--edit')
  })

  test('one display at a time, and an unknown value is the look', () => {
    const wire = buildLayers({ ...options, display: 'wireframe' })
    expect(visible(wire, 'edit-halo')).toBe(false)
    expect(visible(buildLayers({ ...options, display: 'edits' }), 'area-fill-partial')).toBe(true)
    expect(displayOf('wireframe')).toBe('wireframe')
    expect(displayOf('edits')).toBe('edits')
    expect(displayOf('full')).toBe('normal')
    expect(displayOf(null)).toBe('normal')
  })

  test('a dashed stroke keeps a data-driven dasharray in every display: the wireframe changes only its outputs', () => {
    // a constant at runtime breaks the layer in MapLibre (layers.ts dashMatch), so the type must not change
    const dashed = { ...options, dashes: new Map([['dashed', [4, 3]]]) }
    for (const id of ['line-stroke-dashed-0', 'area-stroke-dashed']) {
      for (const display of ['normal', 'wireframe'] as const) {
        const value = byId(buildLayers({ ...dashed, display }), id)?.paint?.['line-dasharray']
        expect(Array.isArray(value) && value[0]).toBe('match')
      }
      const solid = JSON.stringify(
        byId(buildLayers({ ...dashed, display: 'wireframe' }), id)?.paint?.['line-dasharray'],
      )
      expect(solid).toContain('[1,0]')
      expect(solid).not.toContain('[4,3]')
    }
  })
})

describe('the focus glow (a relation open beside the inspector)', () => {
  type Painted = { id: string; paint?: Record<string, unknown> }
  const find = (layers: LayerSpecification[], id: string) =>
    layers.find((l) => l.id === id) as unknown as Painted | undefined
  const FOCUS_LAYERS = [
    'focus-halo-areas',
    'focus-halo',
    'focus-halo-vertex',
    'focus-halo-points',
    'focus-halo-pin',
  ]

  test('is violet, reads the focus state and nothing else for its opacity', () => {
    const layers = buildLayers(options)
    for (const id of FOCUS_LAYERS) {
      const layer = find(layers, id)!
      expect(layer).toBeDefined()
      const colour = layer.paint?.['line-color'] ?? layer.paint?.['circle-color']
      expect(colour).toBe('#7c3aed')
      const opacity = JSON.stringify(
        layer.paint?.['line-opacity'] ?? layer.paint?.['circle-opacity'],
      )
      expect(opacity).toContain('"feature-state","focus"')
      expect(opacity).not.toContain('related')
      expect(opacity).not.toContain('hover')
    }
  })

  test('is wider than the related halo', () => {
    const layers = buildLayers(options)
    const related = find(layers, 'highlight-halo-areas')!
    const focus = find(layers, 'focus-halo-areas')!
    expect(JSON.stringify(focus.paint?.['line-width'])).toContain('2.2')
    expect(JSON.stringify(related.paint?.['line-width'])).not.toContain('2.2')
    expect(JSON.stringify(focus.paint?.['line-opacity'])).toContain('0.55')
  })

  test('the related halo is violet; hover and selection have their outline on top', () => {
    for (const id of ['highlight-halo', 'highlight-halo-vertex', 'highlight-halo-points']) {
      const halo = find(buildLayers(options), id)!
      expect(JSON.stringify(halo.paint)).toContain('"#7c3aed"')
      expect(JSON.stringify(halo.paint)).not.toContain('#00e5ff')
    }
  })

  test('each glow layer has its edit and selection twins, so it follows a dragged node', () => {
    const layers = buildLayers(options)
    for (const id of FOCUS_LAYERS) {
      expect(find(layers, `${id}--select`)).toBeDefined()
      expect(find(layers, `${id}--edit`)).toBeDefined()
    }
  })

  test('sits under the data layers and under the narrow related halo, which stays crisp over it', () => {
    const ids = buildLayers(options).map((l) => l.id)
    expect(ids.indexOf('focus-halo')).toBeLessThan(ids.indexOf('highlight-halo'))
    expect(ids.indexOf('focus-halo')).toBeLessThan(ids.indexOf('vertex'))
    expect(ids.indexOf('focus-halo-points')).toBeLessThan(ids.indexOf('point-pin'))
  })
})
