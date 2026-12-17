/**
 * The MapLibre layers that draw OSM data in iD's look. Pure data: no map calls here.
 * Paint values come from feature properties set by the builder (build.ts).
 */
import { NEIGHBOUR_RANGE } from '@osm-editor-kit/maid-levels'
import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  LayerSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import { LOCKED_DASH, READ_ONLY_OPACITY } from './build'
import {
  GLYPH_BOX_HEIGHT,
  GLYPH_BOX_WIDTH,
  GLYPH_IMAGE_PREFIX,
  GLYPH_MIN_SCALE,
  GLYPH_REST_SPACING,
  GLYPH_SPACING,
  KEEPOUT_IMAGE,
  KEEPOUT_SIZE,
  LENS_MARK_OFFSET,
  LENS_MARK_PREFIX,
  LENS_MARK_SPACING,
  LENS_MARK_TURN,
  SIDE_IMAGE_PREFIX,
  SIDE_SPACING,
  squarePadding,
} from './direction'
import {
  FIELD_SIDE_ARROW,
  HELPER_CASING_PAD,
  HELPER_COLOUR,
  HELPER_DASHED,
  HIGHLIGHT_EDGE,
  SIDE_ARROW,
} from './field-side'
import { GLYPH_HEIGHT } from './glyph'
import {
  CONE_IMAGE,
  CONE_IMAGE_WIDE,
  CONE_PREVIEW_IMAGE,
  CONE_PREVIEW_IMAGE_WIDE,
  CONE_PREVIEW_STATE,
  CONE_SLOTS,
  CONE_ZOOM,
  PIN_HEAD_ABOVE,
} from './viewfield'
import { RING_EDGE_WIDTH, RING_HUE_WIDTH } from './way-hull'

/**
 * The strokes' width in the wireframe: thicker than iD's 1px, as a MapLibre hairline reads thinner than iD's SVG one
 * (Tobias 2026-12-01). A read-only line keeps 1px, dashed, so editable and locked differ in the wireframe too.
 */
export const WIRE_WIDTH: ExpressionSpecification = ['case', ['has', 'ro'], 1, 1.5]

export const SOURCES = {
  areas: 'osm-areas',
  lines: 'osm-lines',
  points: 'osm-points',
  vertices: 'osm-vertices',
  highlight: 'osm-highlight',
  /** Guide lines of a constraint while a node is drawn or dragged (engine.setGuides); not interactive */
  guides: 'osm-guides',
} as const

/**
 * Small twin sources for the features that are being changed right now. While a vertex is
 * dragged, its ways live here, so each step re-tiles a handful of features and not the scene.
 */
export const EDIT_SOURCES = {
  areas: 'osm-areas-edit',
  lines: 'osm-lines-edit',
  points: 'osm-points-edit',
  vertices: 'osm-vertices-edit',
} as const
const EDIT_OF: Record<string, string> = {
  [SOURCES.areas]: EDIT_SOURCES.areas,
  [SOURCES.lines]: EDIT_SOURCES.lines,
  [SOURCES.points]: EDIT_SOURCES.points,
  [SOURCES.vertices]: EDIT_SOURCES.vertices,
}

/**
 * Small sources for the selection: a copy of every selected feature, whatever tier it is in. The layers draw
 * them below the floor of the data (see `buildLayers`), so the selection stays on the map when the rest is hidden.
 */
export const SELECT_SOURCES = {
  areas: 'osm-areas-select',
  lines: 'osm-lines-select',
  points: 'osm-points-select',
  vertices: 'osm-vertices-select',
} as const
/**
 * The middle point of every line, one per way, in each tier (base, live, selection): the centre glyph is drawn from
 * them (line-centre.ts). The sender fills them from the line sources' updates and the engine gives them the lines'
 * feature state, so they hold the same ids and states as their lines. Not in SOURCES: they are no SourceName.
 */
export const LINE_CENTRE_SOURCES = {
  base: 'osm-line-centres',
  live: 'osm-line-centres-edit',
  select: 'osm-line-centres-select',
} as const
const CENTRE_OF: Record<string, string> = {
  [SOURCES.lines]: LINE_CENTRE_SOURCES.base,
  [EDIT_SOURCES.lines]: LINE_CENTRE_SOURCES.live,
  [SELECT_SOURCES.lines]: LINE_CENTRE_SOURCES.select,
}
/** The centre source that goes with a line source, or undefined for any other source */
export function centreSourceOf(sourceId: string): string | undefined {
  return CENTRE_OF[sourceId]
}
/** The source and, for a line source, its centre source: where a line's feature state goes */
export function withCentres(sourceId: string): string[] {
  const centre = CENTRE_OF[sourceId]
  return centre ? [sourceId, centre] : [sourceId]
}
EDIT_OF[LINE_CENTRE_SOURCES.base] = LINE_CENTRE_SOURCES.live

const SELECT_OF: Record<string, string> = {
  [SOURCES.areas]: SELECT_SOURCES.areas,
  [SOURCES.lines]: SELECT_SOURCES.lines,
  [SOURCES.points]: SELECT_SOURCES.points,
  [SOURCES.vertices]: SELECT_SOURCES.vertices,
  [LINE_CENTRE_SOURCES.base]: LINE_CENTRE_SOURCES.select,
}

/**
 * The hovered and the selected points, as copies on a source of their own: the pin of `active-point-pin` is drawn
 * from it. A few features, sent whole on each change (engine.ts `syncActive`), so MapLibre lays out and asks for the
 * pin images of those points only. Not in SOURCES: the layer has no feature state, no edit twin and no selection
 * twin (buildLayers). Below the layer's floor the selection's pins are drawn by the `point-pin--select` twin.
 */
export const ACTIVE_SOURCE = 'osm-points-active'

/**
 * The ids whose pin the active source holds: the hovered point and the selected ones, each once. Only nodes have
 * pins; a way or a relation is left out. A node that is a vertex is left out by the engine, which knows the ways.
 */
export function activePinIds(hoverId: string | null, selectedIds: readonly string[]): string[] {
  const out = new Set<string>()
  if (hoverId?.startsWith('n')) out.add(hoverId)
  for (const id of selectedIds) if (id.startsWith('n')) out.add(id)
  return [...out]
}

/**
 * MapLibre zoom (512 px) from which lines, areas and points are drawn: OSM 12, the lowest zoom the data is drawn
 * at (docs/research/zoom-study.md, D3). Below it only the selection is drawn.
 */
export const DRAW_ZOOM = 11
/**
 * MapLibre zoom from which vertices and symbols (labels, icons) are drawn: OSM 16, the load zoom. Below it only the
 * selection is drawn. Chosen without a measurement: symbols are placed for everything in view, so they are the
 * first thing to measure at OSM 12 to 15 (see the notes in docs/research/zoom-study.md).
 */
export const DETAIL_ZOOM = 15
/**
 * MapLibre zoom from which the nodes on lines and areas (vertices) are drawn: OSM 18. Further out the map is for
 * finding your way, and the lines and areas already show the shapes: a node with tags is a small hint dot there
 * (vertex-hint), a node without tags is drawn only when its way is selected (the selection's twin). Points are hint
 * dots there too, and address plaques start here (ADR 0014).
 */
export const VERTEX_ZOOM = 17
/** MapLibre's largest zoom (OSM 24) */
const MAX_ZOOM = 24

/**
 * What the map shows of the data, one at a time (iD's wireframe and highlight-edits, W and G): `normal` the look
 * (a band along the inside edge of areas), `wireframe` the outlines alone, `edits` the features created or changed here
 * in colour. The engine holds it (`engine.display`); a URL or stored value names it (`displayOf`).
 */
export const DISPLAYS = ['normal', 'wireframe', 'edits'] as const
export type MapDisplay = (typeof DISPLAYS)[number]

/** The display a URL or stored value names; anything else is the normal look */
export function displayOf(value: string | null | undefined): MapDisplay {
  return value === 'wireframe' || value === 'edits' ? value : 'normal'
}

/** The map's global state with the level being edited (engine.setLevel) as text, `none` for the features without a level; unset: no level mode */
export const LEVEL_STATE = 'level'
/** The same level as a number, for the levels next to it (NEIGHBOUR_RANGE) */
export const LEVEL_NUMBER_STATE = 'levelNumber'
/** Whether the features without a level show while a level is edited (engine.setUnleveledVisible) */
export const UNLEVELED_STATE = 'unleveled'
/** The level whose button the pointer is on, as text (engine.hoverLevel); unset: none */
export const LEVEL_HOVER_STATE = 'levelHover'
/** How visible a feature is that shows but is locked: on a level next to the edited one, or without a level */
const OFF_LEVEL_OPACITY = 0.2
/** How visible the other features are while a level's button is hovered, so that its features stand out */
const HOVER_OTHERS_OPACITY = 0.1

const chosenLevel: ExpressionSpecification = [
  'to-string',
  ['coalesce', ['global-state', LEVEL_STATE], ''],
]
const chosenNumber: ExpressionSpecification = [
  'to-number',
  ['coalesce', ['global-state', LEVEL_NUMBER_STATE], 0],
]
const unleveledShown: ExpressionSpecification = [
  'to-boolean',
  ['coalesce', ['global-state', UNLEVELED_STATE], true],
]
const hoveredLevel: ExpressionSpecification = [
  'to-string',
  ['coalesce', ['global-state', LEVEL_HOVER_STATE], ''],
]
const isOn = (level: ExpressionSpecification): ExpressionSpecification => [
  '>=', ['index-of', ['concat', ';', level, ';'], ['get', 'lv']], 0,
] // prettier-ignore

/**
 * The level mode's rule (packages/levels shown.ts), without a hover: 1 for a feature on the edited level, or for every
 * feature when no level is edited; OFF_LEVEL_OPACITY (shown, locked) for a feature on a level up to NEIGHBOUR_RANGE
 * away and for a feature without a level while those show; 0 (hidden) for the others. While the features without a
 * level are edited (`none`), they are 1 and every feature with a level is hidden. A feature carries its levels as
 * `lv`, `;-1;0;`, and its lowest and highest as `lo` and `hi` (build.ts). A building outline without a level (`al`)
 * stands on every level and is always 1.
 */
const LEVEL_SHOWN: ExpressionSpecification = [
  'case',
  ['==', chosenLevel, ''], 1,
  ['has', 'al'], 1,
  ['!', ['has', 'lv']], ['case', ['==', chosenLevel, 'none'], 1, unleveledShown, OFF_LEVEL_OPACITY, 0],
  ['==', chosenLevel, 'none'], 0,
  isOn(chosenLevel), 1,
  ['all',
    ['<=', ['to-number', ['get', 'lo']], ['+', chosenNumber, NEIGHBOUR_RANGE]],
    ['>=', ['to-number', ['get', 'hi']], ['-', chosenNumber, NEIGHBOUR_RANGE]],
  ], OFF_LEVEL_OPACITY,
  0,
] // prettier-ignore

/** True for a feature of the hovered level (`none`: a feature without a level) */
const onHoveredLevel: ExpressionSpecification = [
  'case',
  ['==', hoveredLevel, 'none'], ['!', ['has', 'lv']],
  ['has', 'lv'], isOn(hoveredLevel),
  false,
] // prettier-ignore

/**
 * LEVEL_SHOWN, and while a level is hovered (its button in the picker, an offer of the "Set level" menu) its features
 * at full opacity, also a hidden level's, and the others faint. The picker hovers only the levels that show.
 * It reads the global state in paint only: a level change repaints the loaded tiles and builds nothing again (a
 * global state in a filter or layout would reload the source).
 */
const LEVEL_DIM: ExpressionSpecification = [
  'let', 'shown', LEVEL_SHOWN,
  ['case',
    ['==', hoveredLevel, ''], ['var', 'shown'],
    onHoveredLevel, 1,
    ['min', ['var', 'shown'], HOVER_OTHERS_OPACITY],
  ],
] // prettier-ignore

/** The labels: on the edited level only (and on the hovered one); a dimmed label cannot be read and is noise (Tobias, 2026-10-21) */
const LEVEL_TEXT: ExpressionSpecification = [
  'case',
  ['==', chosenLevel, ''], 1,
  ['all', ['!=', hoveredLevel, ''], onHoveredLevel], 1,
  ['!', ['has', 'lv']], ['case', ['==', chosenLevel, 'none'], 1, 0],
  ['==', chosenLevel, 'none'], 0,
  isOn(chosenLevel), 1,
  0,
] // prettier-ignore

/** READ_ONLY_OPACITY for a feature a filter makes read-only (`ro`), else 1 */
const READ_ONLY_DIM: ExpressionSpecification = ['case', ['has', 'ro'], READ_ONLY_OPACITY, 1]

/**
 * An opacity times LEVEL_DIM. A zoom curve stays on top (MapLibre takes `zoom` only as the input of a top-level
 * `interpolate` or `step`), so each of its outputs is multiplied instead.
 */
function dimmedByLevel(value: unknown, factor: ExpressionSpecification = LEVEL_DIM): unknown {
  if (Array.isArray(value) && JSON.stringify(value).includes('"zoom"')) {
    if (value[0] === 'interpolate')
      return value.map((item, index) =>
        index >= 4 && index % 2 === 0 ? ['*', item, factor] : item,
      )
    if (value[0] === 'step')
      return value.map((item, index) =>
        index >= 2 && index % 2 === 0 ? ['*', item, factor] : item,
      )
  }
  return ['*', value ?? 1, factor]
}

/** iD's visual diff colours (css/20_map.css): created, retagged, moved or re-noded. Read from a feature's `ed` property. */
const EDIT_COLOUR: ExpressionSpecification = [
  'match', ['get', 'ed'], 'added', '#85ff67', 'retagged', '#fcde5a', '#ff7e2e',
] // prettier-ignore

export type LayerOptions = {
  /** What the map shows of the data (MapDisplay). Absent: the normal look. */
  display?: MapDisplay
  /** Dash patterns seen so far (build.ts dashPatterns) */
  dashes: Map<string, number[]>
  /** Latitude of the scene, for converting metres to pixels */
  lat: number
  labels: boolean
  icons: boolean
  /** 'fit': pins where there is room (dots always). 'all': every pin, overlapping, like iD when it does not hide them. */
  pins: 'fit' | 'all'
  /** Hides all of the OSM data at every zoom, and draws only the selection. Off by default. */
  selectionOnly?: boolean
  /**
   * Whether anything is selected, so the selection's copies have something to draw. Default true (all twins shown).
   * False hides the twins (`visibility: none`): MapLibre gives no tiles to a source that no visible layer uses
   * (`TileManager.update`), so an empty selection source costs no worker round trips per zoom step. The zoom is not an
   * input: a twin above its floor is hidden by its own maxzoom, which costs as little.
   */
  selectTwins?: boolean
  /**
   * A line-focused editor (the app's `lineFocus`, Maid Bicycle): two-way lines show their riding direction at rest
   * (`line-two-way`). Off: only on hover and selection.
   */
  lineFocus?: boolean
}

/**
 * The glyph image of a line (direction.ts glyphImageId) from its properties: `kind` an expression of the glyph kind,
 * in the state, light (`lt`) or ink
 */
function glyphImage(
  kind: ExpressionSpecification | string,
  state: 'rest' | 'active',
): ExpressionSpecification {
  return ['concat', GLYPH_IMAGE_PREFIX, kind, `-${state}-`, ['case', ['has', 'lt'], 'light', 'ink']]
}

/**
 * The glyph's size with its line (direction.ts GLYPH_MIN_SCALE): inside a road's fill, 1 px clear of each casing, at
 * most its full height; on a thinner line the smallest size, lying over the line. By the stroke width of the zoom.
 */
function glyphSize(low: number): ExpressionSpecification {
  const scale = (prop: string): ExpressionSpecification => [
    'max', GLYPH_MIN_SCALE, ['min', 1, ['/', ['-', ['get', prop], 2], GLYPH_HEIGHT]],
  ] // prettier-ignore
  return ['step', ['zoom'], scale('swl'), low, scale('sw')]
}

const ACTIVE: ExpressionSpecification = [
  'any',
  ['boolean', ['feature-state', 'hover'], false],
  ['boolean', ['feature-state', 'selected'], false],
]
/** A line's rest glyphs, hidden while it is hovered or selected: its active glyphs show on the same anchors */
const REST_GLYPH_OPACITY: ExpressionSpecification = [
  'case',
  ACTIVE,
  0,
  ['coalesce', ['get', 'ao'], 1],
]
/** A line's active glyphs (with the drawing triangle): only while it is hovered or selected */
const ACTIVE_GLYPH_OPACITY: ExpressionSpecification = [
  'case',
  ACTIVE,
  ['coalesce', ['get', 'ao'], 1],
  0,
]

/**
 * iD switches to thinner lines at "low zoom": up to OSM zoom ~17.2 at Berlin's latitude
 * (renderer/map.js). MapLibre zoom is OSM zoom minus one.
 */
function lowZoomThreshold(lat: number) {
  const a = Math.min(Math.abs(lat), 60)
  return 18.5 - (a / 60) * 1.5 - 1
}

/**
 * The colour of hover and selection: cyan, not iD's red, which is the red of iD's buildings and close to the reds of the
 * lenses (docs/design/map-highlights.md, docs/research/selection-style.md). Cyan is the colour least used for lines on
 * Maid's maps, and stays clear of the violet of relations and the white of helpers for every colour vision.
 */
export const SELECTION_COLOUR = '#00e5ff'
const HOVER = SELECTION_COLOUR
const HOVER_EDGE = HIGHLIGHT_EDGE
/** The fill of a helper shape (a tool's rectangle, room or extrusion) */
export const HELPER_FILL_OPACITY = 0.15
/** The colour of the hover and selection marks the app draws as images (PIN_OUTLINE, PLAQUE_SHADOW) */
export const SHADOW_COLOUR = HOVER
/**
 * The outline of a hovered or selected pin: the selection's ring, following the pin's own shape at a small gap, tip
 * included, so the place the pin stands on stays visible. The image is the pin grown by SHADOW_PAD on each side
 * (packages/shell/src/images.ts makePinOutline).
 */
export const PIN_OUTLINE = 'outline-pin'
/** The address plaque's shadow: a box the layer stretches around the plaque, as iD's shadow of the plaque */
export const PLAQUE_SHADOW = 'shadow-plaque'
/** How far the pin's outline and the plaque's shadow reach beyond the pin or plaque, in px */
export const SHADOW_PAD = 8
/** The opacity of a shadow on the active source, which has no feature state: its copies say whether they are selected */
const SELECTED_SHADOW_OPACITY = 0.7
const activeShadowOpacity: ExpressionSpecification = [
  'case', ['boolean', ['get', 'sel'], false], SELECTED_SHADOW_OPACITY, 0.4,
] // prettier-ignore
/** The relation column's colour (the focus glow of a relation open beside the inspector) */
const FOCUS = '#7c3aed'
/** The focus glow is this many times the halo width (the `related` halo is 1x) */
const FOCUS_GLOW = 2.2
/**
 * MapLibre zoom from which points are pins (OSM zoom 19); below it they are dots. Chosen on the dense scene: at OSM
 * zoom 17 all its pins cover the map. It is an integer on purpose: MapLibre lays a layer out from floor(minzoom), so a
 * tile at the zoom below would ask for every pin image before one is drawn (see docs/research/performance-2026-10-13.md).
 */
export const PIN_ZOOM = 18
/** The address plaque image (packages/shell/src/images.ts) */
export const ADDRESS_PLAQUE = 'addr-plaque'

/**
 * The layers of the map, bottom to top. The data layers (the OSM sources) draw from their floor (DRAW_ZOOM,
 * DETAIL_ZOOM for symbols, VERTEX_ZOOM for vertices) and not below it: there only the selection is drawn, by the twin
 * on the selection source. The highlight layers (the selection's shape, the tools) are never floored.
 */
export function buildLayers(options: LayerOptions) {
  const selectionOnly = options.selectionOnly === true
  // with selectionOnly the data is hidden, so the selection's copies are always drawn (at every zoom their layer has)
  const twinsShown = selectionOnly || options.selectTwins !== false
  // Each layer is followed by its twin on the edit source, so stacking stays the same.
  // The original of a feature that is being edited is hidden through feature state, which
  // costs nothing; taking it out of the big source would re-tile the whole source.
  const editing: ExpressionSpecification = ['boolean', ['feature-state', 'editing'], false]
  const OPACITY: Record<string, string[]> = {
    line: ['line-opacity'],
    fill: ['fill-opacity'],
    circle: ['circle-opacity', 'circle-stroke-opacity'],
    symbol: ['icon-opacity', 'text-opacity'],
  }
  const out: LayerSpecification[] = []
  for (const layer of buildMainLayers(options)) {
    const source = 'source' in layer ? layer.source : undefined
    if (typeof source !== 'string' || source === SOURCES.highlight) {
      out.push(layer)
      continue
    }
    const floor = floorOf(layer)
    // the OSM data is dimmed on other levels than the one being edited (LEVEL_DIM); the active points are hovered or
    // selected, and a feature on another level is neither
    const dimmed = source === ACTIVE_SOURCE ? [] : (OPACITY[layer.type] ?? [])
    const leveled: Record<string, unknown> = { ...layer.paint }
    // a feature a filter makes read-only is faint as well (build.ts markReadOnly)
    // (only points, vertices and labels: a read-only line or area is drawn dashed instead, build.ts lockLine)
    const readOnlyDim = layer.type === 'line' || layer.type === 'fill' ? 1 : READ_ONLY_DIM
    for (const prop of dimmed)
      leveled[prop] = dimmedByLevel(leveled[prop], [
        '*', prop === 'text-opacity' ? LEVEL_TEXT : LEVEL_DIM, readOnlyDim,
      ]) // prettier-ignore
    const floored = {
      ...layer,
      ...(dimmed.length > 0 ? { paint: leveled } : {}),
      minzoom: Math.max(layer.minzoom ?? 0, floor),
    } as LayerSpecification
    const shown = selectionOnly
      ? ({
          ...floored,
          layout: { ...floored.layout, visibility: 'none' as const },
        } as LayerSpecification)
      : floored
    // the active source holds only the hovered and selected points: it has no edit or selection twin
    if (source === ACTIVE_SOURCE) {
      out.push(shown)
      // Below the floor (and with selectionOnly) the selected plaques are the twins on the selection source, so their
      // shadows are drawn there too: from the point layer's selection source, where every copy is selected. A selected
      // pin has its ring on top instead (selectionOutlineLayers), so the pin's shadow has no twin.
      if (layer.id === 'highlight-shadow-plaque') {
        const twin = selectionTwin(layer, SOURCES.points, floor, selectionOnly, twinsShown)
        out.push({
          ...twin,
          paint: { ...twin.paint, 'icon-opacity': SELECTED_SHADOW_OPACITY },
        } as LayerSpecification)
      }
      continue
    }
    const editSource = EDIT_OF[source]
    if (editSource) {
      const paint: Record<string, unknown> = { ...floored.paint }
      for (const prop of OPACITY[layer.type] ?? [])
        paint[prop] = ['case', editing, 0, paint[prop] ?? 1]
      out.push(
        { ...shown, paint } as LayerSpecification,
        { ...shown, id: `${layer.id}--edit`, source: editSource } as LayerSpecification,
      )
    } else out.push(shown)
    // Cones (coneLayers) are drawn above the data floor only. Nothing is kept below it, so a cone has no selection twin.
    // Nor has the hint dot of a vertex: a selected vertex is drawn whole by the twin of `vertex`.
    if (!layer.id.startsWith('cone-') && layer.id !== 'vertex-hint')
      out.push(selectionTwin(layer, source, floor, selectionOnly, twinsShown))
  }
  return out
}

/**
 * The cones a node would have with the value of the field button that is hovered or focused (field-overlay.ts `cones`,
 * viewfield.ts conePreviewFeatures): the wedge of the real cones, as a helper (white on navy), on the highlight source,
 * above the real cones. One layer per slot for a vertex and one for a standalone point, which can be a pin: its cone
 * then comes out of the pin's head, as the real one (coneLayers). From every zoom: the preview answers a hover, so it is
 * not left out where the real cones are.
 */
function conePreviewLayers(options: LayerOptions): LayerSpecification[] {
  const pinFrom = !options.icons ? undefined : options.pins === 'all' ? 0 : PIN_ZOOM
  // a vertex with an icon is a disc, a point is a dot or (from the pin zoom) a pin: the gaps of the real cones
  const vertexImage = options.icons ? CONE_PREVIEW_IMAGE_WIDE : CONE_PREVIEW_IMAGE
  const pointImage: string | ExpressionSpecification =
    pinFrom === undefined
      ? CONE_PREVIEW_IMAGE
      : pinFrom === 0
        ? CONE_PREVIEW_IMAGE_WIDE
        : ['step', ['zoom'], CONE_PREVIEW_IMAGE, pinFrom, CONE_PREVIEW_IMAGE_WIDE]
  const head = ['literal', [0, -PIN_HEAD_ABOVE]]
  const out: LayerSpecification[] = []
  for (let slot = 0; slot < CONE_SLOTS; slot++) {
    const prop = `d${slot}`
    for (const [kind, letter] of [
      ['vertex', 'v'],
      ['point', 'p'],
    ] as const) {
      out.push({
        id: `field-cone-${letter}${slot}`,
        type: 'symbol',
        source: SOURCES.highlight,
        filter: [
          'all',
          ['==', ['get', 'state'], CONE_PREVIEW_STATE],
          ['==', ['get', 'kind'], kind],
          ['has', prop],
        ],
        layout: {
          'icon-image': kind === 'vertex' ? vertexImage : pointImage,
          'icon-rotate': ['get', prop],
          'icon-rotation-alignment': 'map',
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        ...(kind === 'point' && pinFrom !== undefined
          ? {
              paint: {
                'icon-translate':
                  pinFrom === 0 ? head : ['step', ['zoom'], ['literal', [0, 0]], pinFrom, head],
                'icon-translate-anchor': 'viewport',
              },
            }
          : {}),
      } as LayerSpecification)
    }
  }
  return out
}

/**
 * The viewfield cones (viewfield.ts): one symbol layer per slot on each of the vertex and the point source.
 * Each feature with a `d<slot>` bearing gets its cone, rotated to that bearing about its node. The image's
 * bottom edge is the anchor, and the narrow end of the wedge comes out from under what the node is drawn as: a plain
 * circle (iD's 3 px), a vertex disc with an icon, or a pin. On a pin the cone turns about the centre of the pin's head
 * (moved up on the screen, as the pin stands upright on a turned map), so it comes out of the head and the pin does
 * not hide it; iD draws such a point as a vertex instead. Drawn under the vertices and points (they are listed after
 * these layers), above the lines and areas, as iD does. The `--edit` twins come from buildLayers, like those of the
 * data, so a cone follows a node that is being dragged.
 */
function coneLayers(options: LayerOptions): LayerSpecification[] {
  // the zoom from which points are pins (layers of the points below): none without icons
  const pinFrom = !options.icons ? undefined : options.pins === 'all' ? 0 : PIN_ZOOM
  const onPin = <T>(dot: T, pin: T): T | ExpressionSpecification =>
    pinFrom === undefined
      ? dot
      : pinFrom === 0
        ? pin
        : (['step', ['zoom'], dot, pinFrom, pin] as ExpressionSpecification)
  const out: LayerSpecification[] = []
  for (let slot = 0; slot < CONE_SLOTS; slot++) {
    const prop = `d${slot}`
    for (const [source, kind] of [
      [SOURCES.vertices, 'v'],
      [SOURCES.points, 'p'],
    ] as const) {
      const image =
        kind === 'p'
          ? onPin(CONE_IMAGE, CONE_IMAGE_WIDE)
          : options.icons
            ? ['case', ['has', 'icon'], CONE_IMAGE_WIDE, CONE_IMAGE]
            : CONE_IMAGE
      out.push({
        id: `cone-${kind}${slot}`,
        type: 'symbol',
        source,
        minzoom: CONE_ZOOM,
        filter: ['has', prop],
        layout: {
          'icon-image': image as ExpressionSpecification,
          'icon-rotate': ['get', prop],
          // the bearing is on the map, so a turned map turns the cone with it
          'icon-rotation-alignment': 'map',
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        ...(kind === 'p' && pinFrom !== undefined
          ? {
              paint: {
                'icon-translate': onPin<unknown>(
                  ['literal', [0, 0]],
                  ['literal', [0, -PIN_HEAD_ABOVE]],
                ),
                // up on the screen, where the pin's head is, however the map is turned
                'icon-translate-anchor': 'viewport',
              },
            }
          : {}),
      } as LayerSpecification)
    }
  }
  return out
}

/**
 * Below VERTEX_ZOOM (OSM 18) the map is for finding your way: a point, or a node with tags on a line, is only a hint
 * that something is there, a small grey dot without outline (ADR 0014).
 */
const HINT_RADIUS = 1.5
const HINT_COLOUR = '#ccc'
/** A point's dot: the hint below VERTEX_ZOOM, the dot to work with from there on */
const POINT_DOT_PAINT = {
  'circle-radius': ['step', ['zoom'], HINT_RADIUS, VERTEX_ZOOM, 3],
  'circle-color': ['step', ['zoom'], HINT_COLOUR, VERTEX_ZOOM, '#fff'],
  'circle-stroke-color': '#444',
  'circle-stroke-width': ['step', ['zoom'], 0, VERTEX_ZOOM, 1],
} satisfies CircleLayerSpecification['paint']

/** The vertex layers that draw from DETAIL_ZOOM, not VERTEX_ZOOM (floorOf) */
const FROM_DETAIL = new Set([
  'vertex-hint',
  'highlight-halo-vertex',
  'edit-halo-vertex',
  'focus-halo-vertex',
])

/** The MapLibre zoom from which a data layer draws: vertices from OSM 18, symbols at the load zoom, the rest from OSM 12 */
function floorOf(layer: LayerSpecification) {
  const source = 'source' in layer ? layer.source : undefined
  // the hint dots and the marks around a vertex (hover and selection, an edit, a relation's focus) keep the load zoom:
  // they are drawn only for a vertex that is hinted, selected, edited or in focus
  if (source === SOURCES.vertices) return FROM_DETAIL.has(layer.id) ? DETAIL_ZOOM : VERTEX_ZOOM
  return layer.type === 'symbol' ? DETAIL_ZOOM : DRAW_ZOOM
}

/**
 * The selection's copy of a data layer: the same look, on the selection source. It is drawn below the layer's
 * floor, where the data itself is hidden, so the selection is drawn at every zoom down to the lowest one. Above
 * the floor the data layer draws the selection, so the twin stops there (its own maxzoom still applies). With
 * `selectionOnly` the data layers are hidden, so the twin draws at every zoom its layer has.
 */
/** The layers of the glyphs and side markers: drawn from OSM 16 only, the selection's copies too */
const DIRECTION_LAYERS = new Set([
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

function selectionTwin(
  layer: LayerSpecification,
  source: string,
  floor: number,
  selectionOnly: boolean,
  shown: boolean,
): LayerSpecification {
  // With selectionOnly the bound is always set, to MapLibre's maximum where the layer has none: MapLibre keeps the
  // old bound when a zoom range is set to undefined, so a switch back would leave the twin stopped at the floor.
  const maxzoom = selectionOnly
    ? (layer.maxzoom ?? MAX_ZOOM)
    : Math.min(floor, layer.maxzoom ?? floor)
  const twin = withoutZoomRange(layer)
  return {
    ...twin,
    id: `${layer.id}--select`,
    source: SELECT_OF[source],
    // the direction markers keep their own lower bound (OSM 16, as iD); the others draw the selection at every zoom
    ...(DIRECTION_LAYERS.has(layer.id) ? { minzoom: layer.minzoom } : {}),
    maxzoom,
    // nothing selected: hidden, so its source is not used and asks for no tiles (see LayerOptions.selectTwins)
    ...(shown ? {} : { layout: { ...twin.layout, visibility: 'none' as const } }),
  } as LayerSpecification
}

/** The layer's properties without its zoom range (minzoom and maxzoom) */
function withoutZoomRange(layer: LayerSpecification): LayerSpecification {
  return Object.fromEntries(
    Object.entries(layer).filter(([key]) => key !== 'minzoom' && key !== 'maxzoom'),
  ) as LayerSpecification
}

function buildMainLayers(options: LayerOptions) {
  const low = lowZoomThreshold(options.lat)
  const byZoom = (lowProp: string, prop: string): ExpressionSpecification => [
    'step', ['zoom'], ['get', lowProp], low, ['get', prop],
  ] // prettier-ignore

  // The dash of a stroke by its `prop`. `solid` (the wireframe draws dashes solid, as iD does) keeps the same match with
  // solid outputs: the dasharray stays data-driven in both displays. A data-driven dasharray that becomes a constant
  // at runtime breaks its layer: MapLibre's constant dash positions do not reach the buckets built for the match, so
  // the uniform stays undefined and every frame throws (layers.test.ts pins the shape).
  const dashMatch = (prop: string, solid = false): ExpressionSpecification => {
    const cases: (string | ExpressionSpecification)[] = []
    // the dash of a read-only feature stays in the wireframe: it is what says "locked" there (build.ts lockLine)
    for (const [key, pattern] of options.dashes)
      cases.push(key, ['literal', solid && key !== LOCKED_DASH ? [1, 0] : pattern])
    if (cases.length === 0) return ['literal', [1, 0]]
    // KEEP: the library types match as one fixed tuple with a label and an output at least once; a spread of
    // pairs (possibly empty before the early return) does not fit it, so the cast stays here
    return [
      'match',
      ['get', prop],
      ...cases,
      ['literal', [1, 0]],
    ] as unknown as ExpressionSpecification
  }

  const layers: LayerSpecification[] = []

  // The wireframe (iD's fill-wireframe): no area fills, no casings and no direction markers, and strokes of 1px at
  // half opacity. Points and vertices stay as they are. The edits highlight (iD's highlight-edited) adds halos.
  // Every layer stays in the list, and the display only changes its paint and visibility: MapLibre puts a layer that
  // is added later on top of the others, so a layer that came and went would be drawn in the wrong place.
  const wire = options.display === 'wireframe'
  const edits = options.display === 'edits'
  // Thicker and stronger than iD's 1px at half opacity: a MapLibre hairline reads thinner than iD's SVG one (Tobias
  // 2026-12-01). A read-only line keeps 1px, dashed, so editable and locked differ in the wireframe too.
  const strokeOpacity = wire ? 0.75 : 1
  const shownIn = (on: boolean) => (on ? 'visible' : 'none') as 'visible' | 'none'
  // --- Areas -------------------------------------------------------------
  // Band along the inside edge: a line offset to the inside by half its width. Its width is
  // capped by the area's own size so that it never spills over the far edge of small areas.
  const metresPerPixelAtZ0 = (40075016.686 * Math.cos((options.lat * Math.PI) / 180)) / 512
  const band = (zoom: number) => [
    'min', ['get', 'fw'], ['*', ['get', 'r'], 2 ** zoom / metresPerPixelAtZ0],
  ] satisfies ExpressionSpecification // prettier-ignore
  const stops = (scale: number) => {
    const out: (number | ExpressionSpecification)[] = []
    for (let z = 12; z <= 24; z++) out.push(z, ['*', scale, band(z)])
    return out
  }
  layers.push({
    id: 'area-fill-partial',
    type: 'line',
    source: SOURCES.areas,
    filter: ['has', 'fc'],
    // Mitred, so the band reaches into the corners of the area. A round join leaves the
    // corners empty, which shows as soon as the band is wider than a small building.
    layout: { 'line-join': 'miter', 'line-miter-limit': 4, visibility: shownIn(!wire) },
    paint: {
      // Opaque colour plus layer opacity: where the band overlaps itself in corners and
      // narrow shapes it does not get darker, as it would with a translucent colour.
      'line-color': ['get', 'fo'],
      'line-layer-opacity': 0.3,
      'line-width': ['interpolate', ['exponential', 2], ['zoom'], ...stops(1)],
      'line-offset': ['interpolate', ['exponential', 2], ['zoom'], ...stops(0.5)],
    },
  })
  layers.push(
    {
      id: 'area-stroke',
      type: 'line',
      source: SOURCES.areas,
      filter: ['all', ['has', 'sc'], ['!', ['has', 'sd']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'sc'],
        'line-width': wire ? WIRE_WIDTH : ['get', 'sw'],
        'line-opacity': strokeOpacity,
      },
    },
    {
      id: 'area-stroke-dashed',
      type: 'line',
      source: SOURCES.areas,
      filter: ['all', ['has', 'sc'], ['has', 'sd']],
      paint: {
        'line-color': ['get', 'sc'],
        'line-width': wire ? WIRE_WIDTH : ['get', 'sw'],
        'line-opacity': strokeOpacity,
        // the wireframe draws a dashed outline solid, as iD does (dashMatch)
        'line-dasharray': dashMatch('sd', wire),
      },
    },
  )

  // --- Focus: the relation open beside the inspector (engine.setFocus) ---
  // A wide, blurred violet glow under its members, drawn under the narrow `related` halo below, and only
  // where the `focus` state is set (0 everywhere else, so the layers cost nothing for other features).
  // The width is the halo width times FOCUS_GLOW, by zoom as byZoom does it. Each layer gets its
  // `--edit` and `--select` twins from buildLayers, like the halos above.
  const focusOpacity: ExpressionSpecification = [
    'case',
    ['boolean', ['feature-state', 'focus'], false],
    0.55,
    0,
  ]
  const glowByZoom = (scale: number): ExpressionSpecification => [
    'step', ['zoom'], ['*', scale, ['get', 'hwl']], low, ['*', scale, ['get', 'hw']],
  ] // prettier-ignore
  layers.push(
    {
      id: 'focus-halo-areas',
      type: 'line',
      source: SOURCES.areas,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': FOCUS,
        'line-width': ['*', FOCUS_GLOW, ['get', 'hw']],
        'line-blur': 2,
        'line-opacity': focusOpacity,
      },
    },
    {
      id: 'focus-halo',
      type: 'line',
      source: SOURCES.lines,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': FOCUS,
        'line-width': glowByZoom(FOCUS_GLOW),
        'line-blur': 2,
        'line-opacity': focusOpacity,
      },
    },
  )

  // --- Hover and selection halo, under the lines like iD's shadow paths ---
  // `related` (members of a relation, a row of the relation UI): a narrow violet halo, the colour of relation editing
  // (ui relation-tone.ts). It stays crisp over the wide, blurred focus glow of the open relation, so a hovered
  // member still stands out there. Hover and selection (HOVER) win over it.
  // A hovered or selected feature has its outline on top instead (selectionOutlineLayers: a ring around a line, a node
  // or a pin, a band outside an area), above the lens and module layers, which hide a halo under the feature. Hover and
  // selection have one shape, at one place: a click only makes it stronger (Tobias, 2026-12-10). Related keeps the halo.
  const opacity: ExpressionSpecification = [
    'case',
    ['boolean', ['feature-state', 'selected'], false], 0,
    ['boolean', ['feature-state', 'hover'], false], 0,
    ['boolean', ['feature-state', 'related'], false], 0.6,
    0,
  ] // prettier-ignore
  // only `related` is drawn here now (opacity above), always violet
  const haloColour = FOCUS
  layers.push(
    {
      id: 'highlight-halo-areas',
      type: 'line',
      source: SOURCES.areas,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': haloColour, 'line-width': ['get', 'hw'], 'line-opacity': opacity },
    },
    {
      id: 'highlight-halo',
      type: 'line',
      source: SOURCES.lines,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': haloColour,
        'line-width': byZoom('hwl', 'hw'),
        'line-opacity': opacity,
      },
    },
  )

  // The edits highlight: a halo under each edited line and area, in the colour of its edit (EDIT_COLOUR)
  layers.push(
    {
      id: 'edit-halo-areas',
      type: 'line',
      source: SOURCES.areas,
      filter: ['has', 'ed'],
      layout: { 'line-cap': 'round', 'line-join': 'round', visibility: shownIn(edits) },
      paint: { 'line-color': EDIT_COLOUR, 'line-width': ['get', 'hw'], 'line-opacity': 0.6 },
    },
    {
      id: 'edit-halo',
      type: 'line',
      source: SOURCES.lines,
      filter: ['has', 'ed'],
      layout: { 'line-cap': 'round', 'line-join': 'round', visibility: shownIn(edits) },
      paint: { 'line-color': EDIT_COLOUR, 'line-width': byZoom('hwl', 'hw'), 'line-opacity': 0.6 },
    },
  )

  // --- Lines: three stacking bands, each with casing below stroke ---------
  for (const band of [-1, 0, 1]) {
    const inBand: ExpressionSpecification = ['==', ['get', 'b'], band]
    const parts = [
      { part: 'casing', color: 'cc', width: 'cw', widthLow: 'cwl', dash: 'cd' },
      { part: 'stroke', color: 'sc', width: 'sw', widthLow: 'swl', dash: 'sd' },
    ]
    for (const p of parts) {
      // the wireframe has no casings: the layers stay, hidden, so the stacking of the others is kept
      const hidden = wire && p.part === 'casing' ? 'none' : 'visible'
      layers.push(
        {
          id: `line-${p.part}-${band}`,
          type: 'line',
          source: SOURCES.lines,
          filter: ['all', inBand, ['has', p.color], ['!', ['has', p.dash]]],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
            'line-sort-key': ['get', 'z'],
            visibility: hidden,
          },
          paint: {
            'line-color': ['get', p.color],
            'line-width': wire ? WIRE_WIDTH : byZoom(p.widthLow, p.width),
            'line-opacity': strokeOpacity,
          },
        },
        {
          id: `line-${p.part}-dashed-${band}`,
          type: 'line',
          source: SOURCES.lines,
          filter: ['all', inBand, ['has', p.color], ['has', p.dash]],
          layout: { 'line-join': 'round', 'line-sort-key': ['get', 'z'], visibility: hidden },
          paint: {
            'line-color': ['get', p.color],
            'line-width': wire ? WIRE_WIDTH : byZoom(p.widthLow, p.width),
            'line-opacity': strokeOpacity,
            // the wireframe draws a dashed line solid, as iD does (dashMatch)
            'line-dasharray': dashMatch(p.dash, wire),
          },
        },
      )
    }
  }

  // direction markers, hidden in the wireframe (iD hides its oneway paths there)
  if (options.icons) {
    const side: ExpressionSpecification = ['concat', SIDE_IMAGE_PREFIX, ['get', 'side']]
    // The glyphs and side markers are symbols along the line (direction.ts): MapLibre leaves out the one that would
    // cover a vertex, since the keep-out squares below are placed first. They block nothing themselves.
    const markerLayout = {
      'symbol-placement': 'line',
      'symbol-spacing': GLYPH_SPACING,
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': false,
      'icon-ignore-placement': true,
      'icon-padding': 0,
    } as const
    const lineFocus = options.lineFocus === true
    // the kind of a line without a glyph of its own: not tagged (a line-focused editor only), two-way, or drawn
    const twoWayKind: ExpressionSpecification = [
      'case',
      ['all', lineFocus, ['has', 'mo']], 'missing',
      ['has', 'tr'], 'both',
      'drawn',
    ] // prettier-ignore
    const twoWayRest: ExpressionSpecification = [
      'all', ['!', ['has', 'ow']], ['any', ['has', 'tr'], ['has', 'mo']],
    ] // prettier-ignore
    // A spaced layer draws a line only when it is at least two spacings long on screen (`len`, metres, against the
    // metres of a pixel at each zoom): a shorter one has the glyph in its middle alone, and no spaced glyph lands
    // right beside it (Tobias, 2026-11-27). Filters see the zoom only at their top, so one `step` per zoom.
    const metresPerPx = (z: number) =>
      (40075016.686 * Math.cos((options.lat * Math.PI) / 180)) / 512 / 2 ** z
    const longEnough = (
      base: ExpressionSpecification,
      spacing: number,
    ): ExpressionSpecification => {
      const at = (z: number): ExpressionSpecification => [
        'all', base, ['>=', ['coalesce', ['get', 'len'], 0], Math.round(2 * spacing * metresPerPx(z) * 100) / 100],
      ] // prettier-ignore
      const out: (number | ExpressionSpecification)[] = [at(15)]
      for (let z = 16; z <= 24; z++) out.push(z, at(z))
      return ['step', ['zoom'], ...out] as unknown as ExpressionSpecification
    }
    const glyphLayer = (
      id: string,
      filter: ExpressionSpecification,
      spacing: number,
      kind: ExpressionSpecification | string,
      state: 'rest' | 'active',
      visibility: 'visible' | 'none',
      centre = false,
    ): LayerSpecification => ({
      id,
      type: 'symbol',
      source: centre ? LINE_CENTRE_SOURCES.base : SOURCES.lines,
      filter,
      minzoom: 15,
      layout: {
        ...markerLayout,
        'symbol-spacing': spacing,
        // The one glyph in the middle of the line, from its centre point (line-centre.ts): one per way, also for a way
        // across a tile border, where `line-center` placed one per tile piece. Turned along the line on the map. Always
        // drawn. Only the rest glyph takes room, so the spaced glyphs of its line keep clear of it; the active one sits
        // on the same place and is invisible at rest, so it takes none and never knocks out another line's glyphs.
        ...(centre
          ? {
              'symbol-placement': 'point',
              'icon-rotate': ['get', 'br'],
              'icon-allow-overlap': true,
              'icon-ignore-placement': state === 'active',
            }
          : {}),
        'icon-image': glyphImage(kind, state),
        'icon-size': glyphSize(low),
        'icon-padding': squarePadding(GLYPH_BOX_WIDTH, GLYPH_BOX_HEIGHT),
        visibility,
      },
      paint: { 'icon-opacity': state === 'rest' ? REST_GLYPH_OPACITY : ACTIVE_GLYPH_OPACITY },
    })
    // Where the sign sits from the line's middle: beside the direction glyph, or on the middle of a line shorter than
    // three times that way on screen.
    const markOffset = (() => {
      const at = (z: number): ExpressionSpecification => [
        'case',
        ['>=', ['coalesce', ['get', 'len'], 0], Math.round(3 * LENS_MARK_OFFSET * metresPerPx(z))],
        ['literal', [LENS_MARK_OFFSET, 0]],
        ['literal', [0, 0]],
      ]
      const out: (number | ExpressionSpecification)[] = [at(15)]
      for (let z = 16; z <= 24; z++) out.push(z, at(z))
      return ['step', ['zoom'], ...out] as unknown as ExpressionSpecification
    })()
    // The sign of a lens on a line (build.ts `mk`). It belongs to the lens's colours, so the
    // wireframe, which keeps those, keeps it too.
    const markImage: ExpressionSpecification = ['concat', LENS_MARK_PREFIX, ['get', 'mk']]
    layers.push(
      // The riding direction (ADR 0017). Each pair draws the rest glyph and the active one (with the drawing triangle)
      // from the same lines, with the same spacing and the same image size, so both sit on the same anchors: hover
      // and selection only fade one into the other through feature state, nothing moves (Tobias, 2026-11-27).
      // A line that always shows its riding direction (build.ts `ow`): every 48 px.
      glyphLayer(
        'line-oneway',
        longEnough(['has', 'ow'], GLYPH_SPACING),
        GLYPH_SPACING,
        ['get', 'ow'],
        'rest',
        shownIn(!wire),
      ),
      glyphLayer(
        'line-oneway-active',
        longEnough(['has', 'ow'], GLYPH_SPACING),
        GLYPH_SPACING,
        ['get', 'ow'],
        'active',
        shownIn(!wire),
      ),
      // Every other line, every 96 px: two-way where traffic uses it, the drawing triangle alone elsewhere (a fence).
      // At rest only in a line-focused editor (LayerOptions.lineFocus), which also marks an untagged cycleway or path.
      glyphLayer(
        'line-two-way',
        longEnough(twoWayRest, GLYPH_REST_SPACING),
        GLYPH_REST_SPACING,
        twoWayKind,
        'rest',
        shownIn(!wire && lineFocus),
      ),
      glyphLayer(
        'line-two-way-active',
        longEnough(['!', ['has', 'ow']], GLYPH_REST_SPACING),
        GLYPH_REST_SPACING,
        twoWayKind,
        'active',
        shownIn(!wire),
      ),
      // A lens's sign again and again along a long line: placed before the spaced glyphs, which give way to it, and after
      // the glyph and the sign in the middle of the line, to which it gives way.
      {
        id: 'line-mark',
        type: 'symbol',
        source: SOURCES.lines,
        filter: longEnough(['has', 'mk'], LENS_MARK_SPACING),
        layout: {
          ...markerLayout,
          'symbol-spacing': LENS_MARK_SPACING,
          'icon-rotation-alignment': 'viewport',
          'icon-ignore-placement': false,
          'icon-image': markImage,
        },
      },
      // One glyph in the middle of every line, so a short one (or a short piece in a tile, where MapLibre places none
      // along the line) shows its direction too (Tobias, 2026-11-27). Above the spaced layers: MapLibre places it first,
      // and the spaced glyphs give way to the rest glyph, so the two never stack. Rest and active again in pairs, from
      // the centre points (LINE_CENTRE_SOURCES).
      glyphLayer(
        'line-oneway-centre',
        ['has', 'ow'],
        GLYPH_SPACING,
        ['get', 'ow'],
        'rest',
        shownIn(!wire),
        true,
      ),
      glyphLayer(
        'line-oneway-centre-active',
        ['has', 'ow'],
        GLYPH_SPACING,
        ['get', 'ow'],
        'active',
        shownIn(!wire),
        true,
      ),
      glyphLayer(
        'line-two-way-centre',
        twoWayRest,
        GLYPH_SPACING,
        twoWayKind,
        'rest',
        shownIn(!wire && lineFocus),
        true,
      ),
      glyphLayer(
        'line-two-way-centre-active',
        ['!', ['has', 'ow']],
        GLYPH_SPACING,
        twoWayKind,
        'active',
        shownIn(!wire),
        true,
      ),
      // A lens's sign near the middle of every line that has one, always drawn: moved along the line, clear of the glyph
      // there, or on the middle of a line too short for that (on screen, by `len` and zoom as in longEnough).
      {
        id: 'line-mark-centre',
        type: 'symbol',
        source: LINE_CENTRE_SOURCES.base,
        filter: ['has', 'mk'],
        layout: {
          'symbol-placement': 'point',
          // turned back by the line's angle, so it stands upright (direction.ts LENS_MARK_PREFIX)
          'icon-image': [
            'concat',
            markImage,
            ':',
            ['*', LENS_MARK_TURN, ['round', ['/', ['get', 'br'], LENS_MARK_TURN]]],
          ],
          'icon-rotate': ['get', 'br'],
          'icon-rotation-alignment': 'map',
          'icon-offset': markOffset,
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
          'icon-padding': 0,
        },
      },
      // Side markers; closed barriers and coastline rings have theirs on the area's outline (build.ts areaFeature).
      // All give way, also embankments that start 7 px off the line: a vertex with an icon reaches 9 px.
      ...(
        [
          ['line', SOURCES.lines],
          ['area', SOURCES.areas],
        ] as const
      ).map(([kind, source]): LayerSpecification => ({
        id: `${kind}-sided`,
        type: 'symbol',
        source,
        filter: ['has', 'side'],
        minzoom: 15,
        layout: {
          ...markerLayout,
          'symbol-spacing': SIDE_SPACING,
          'icon-image': side,
          visibility: shownIn(!wire),
        },
      })),
    )

    // Keep-out squares on the vertices (direction.ts KEEPOUT_IMAGE): never seen, but in the collision index, so the
    // arrows above are left out where they would cover a vertex. The nodes always win (Tobias, 2026-10-28). Above the
    // arrows, so they are placed first; under the labels, so the labels are placed before them and are not moved.
    // A square is as wide as the vertex's circle with its outline (vertex, highlight-vertex). Layout cannot read
    // feature state, so a vertex hidden by it (the original of one being dragged) keeps its square: the arrows leave
    // a gap at its old place until the drag ends.
    const keepout = (px: number) => px / KEEPOUT_SIZE
    const keepoutLayout = {
      'icon-image': KEEPOUT_IMAGE,
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
      'icon-padding': 0,
      'icon-rotation-alignment': 'viewport',
    } as const
    layers.push(
      {
        id: 'arrow-keepout-vertex',
        type: 'symbol',
        source: SOURCES.vertices,
        layout: {
          ...keepoutLayout,
          'icon-size': [
            'step',
            ['zoom'],
            keepout(7),
            16,
            ['case', ['has', 'icon'], keepout(18), keepout(9)],
          ],
        },
      },
      {
        id: 'arrow-keepout-shape',
        type: 'symbol',
        source: SOURCES.highlight,
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'state'], 'shape']],
        layout: { ...keepoutLayout, 'icon-size': ['step', ['zoom'], keepout(7), 16, keepout(9)] },
      },
    )
  }

  // --- Viewfields: under the vertices and points, above the lines (coneLayers) ----
  layers.push(...coneLayers(options))

  // --- Labels of lines and areas: under the vertices, points and the selection, so that no text covers what can be
  // edited (Tobias, 2026-10-22). MapLibre also places the symbols of higher layers first, so the icons win. -----
  if (options.labels) {
    const text = {
      'text-font': ['Open Sans Semibold'],
      'text-field': ['get', 'name'] satisfies ExpressionSpecification,
      'text-size': 12,
    }
    const paint = {
      'text-color': '#333',
      'text-halo-color': 'rgba(255,255,255,0.7)',
      'text-halo-width': 2.5,
    }
    layers.push(
      {
        id: 'label-line',
        type: 'symbol',
        source: SOURCES.lines,
        filter: ['has', 'name'],
        layout: {
          ...text,
          'symbol-placement': 'line',
          'symbol-spacing': 400,
          'text-max-angle': 30,
        },
        paint,
      },
      {
        id: 'label-area',
        type: 'symbol',
        source: SOURCES.areas,
        filter: ['all', ['has', 'name'], ['>', ['get', 'r'], 6]],
        layout: { ...text, 'text-max-width': 8 },
        paint,
      },
    )
  }

  // --- Vertices ------------------------------------------------------------
  const vertexRadius = (lowR: number, r: number): ExpressionSpecification => [
    'step',
    ['zoom'],
    lowR,
    16,
    r,
  ]
  // An empty layer that marks a place in the stack: modules put their layers under it (their BEFORE lists), above the
  // lines and under the vertices. It drew the selection shadow of a shape point once; a selected node now has its ring
  // on top (selectionOutlineLayers).
  layers.push({
    id: 'highlight-halo-shape',
    type: 'circle',
    source: SOURCES.highlight,
    filter: ['==', ['get', 'state'], 'none'],
    paint: { 'circle-opacity': 0 },
  })

  // the shape points of a selected way: iD shows all vertices of the selection. Under the data's vertices, so a
  // selected vertex keeps its icon on top (a crossing's sign); where the data's vertices are not drawn yet (low
  // zoom) these are the only ones
  layers.push({
    id: 'highlight-vertex',
    type: 'circle',
    source: SOURCES.highlight,
    filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'state'], 'shape']],
    paint: {
      'circle-radius': vertexRadius(2.5, 3.5),
      'circle-color': '#fff',
      'circle-stroke-color': '#666',
      'circle-stroke-width': 1,
    },
  })

  // From OSM zoom 17 iD draws a tagged vertex with a preset icon as a larger disc with the icon in it.
  const hasIcon: ExpressionSpecification = ['has', 'icon']
  layers.push(
    // a related vertex: a violet circle under it (hover and selection have their ring on top)
    {
      id: 'highlight-halo-vertex',
      type: 'circle',
      source: SOURCES.vertices,
      paint: {
        'circle-radius': ['step', ['zoom'], 6, 16, ['case', hasIcon, 12, 8]],
        'circle-color': FOCUS,
        'circle-opacity': opacity,
      },
    },
    // the focus glow of a relation open beside the inspector (see the focus layers above)
    {
      id: 'focus-halo-vertex',
      type: 'circle',
      source: SOURCES.vertices,
      paint: {
        'circle-radius': ['step', ['zoom'], 9, 16, ['case', hasIcon, 18, 12]],
        'circle-color': FOCUS,
        'circle-blur': 0.6,
        'circle-opacity': focusOpacity,
      },
    },
    {
      id: 'edit-halo-vertex',
      type: 'circle',
      source: SOURCES.vertices,
      filter: ['has', 'ed'],
      layout: { visibility: shownIn(edits) },
      paint: {
        'circle-radius': ['step', ['zoom'], 6, 16, ['case', hasIcon, 12, 8]],
        'circle-color': EDIT_COLOUR,
        'circle-opacity': 0.8,
      },
    },
    // below VERTEX_ZOOM a node with tags is a hint dot; one without tags (a junction, the end of a way) is not drawn
    {
      id: 'vertex-hint',
      type: 'circle',
      source: SOURCES.vertices,
      filter: ['==', ['get', 't'], 1],
      maxzoom: VERTEX_ZOOM,
      paint: { 'circle-radius': HINT_RADIUS, 'circle-color': HINT_COLOUR },
    },
    {
      id: 'vertex',
      type: 'circle',
      source: SOURCES.vertices,
      paint: {
        'circle-radius': ['step', ['zoom'], 2.5, 16, ['case', hasIcon, 8, 3.5]],
        'circle-color': ['case', ['==', ['get', 's'], 1], '#bbb', '#fff'],
        'circle-stroke-color': '#666',
        'circle-stroke-width': 1,
      },
    },
    {
      id: 'vertex-tagged',
      type: 'circle',
      source: SOURCES.vertices,
      filter: ['all', ['==', ['get', 't'], 1], ['!', hasIcon]],
      paint: { 'circle-radius': vertexRadius(1, 1.5), 'circle-color': '#000' },
    },
  )
  if (options.icons) {
    layers.push({
      id: 'vertex-icon',
      type: 'symbol',
      source: SOURCES.vertices,
      filter: hasIcon,
      minzoom: 16,
      layout: {
        'icon-image': ['concat', 'icon-', ['get', 'icon']],
        // upright on the screen when the map is turned (point symbols; labels on lines follow the line)
        'icon-rotation-alignment': 'viewport',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    })
  } else {
    layers.push({
      id: 'vertex-tagged-icon-dot',
      type: 'circle',
      source: SOURCES.vertices,
      filter: hasIcon,
      paint: { 'circle-radius': vertexRadius(1, 1.5), 'circle-color': '#000' },
    })
  }

  // The helpers of a command, while its button is hovered (docs/design/map-highlights.md): white on a navy casing, as
  // all helpers. `preview`: what the command makes of the selection (make round, square, move, …), dashed.
  // `preview-mark`: the part it is about (the segment delete segment takes out), a solid band. `preview-helper`: a line
  // it would add that is not there yet (the sidewalk extract makes), dashed like the result. The `-glow` layers are the
  // casings; their ids stay, modules stack under them.
  // MapLibre counts dashes in line widths
  const helperDashes = (width: number) => [HELPER_DASHED.dash / width, HELPER_DASHED.gap / width]
  const helperLine = (
    id: string,
    state: string,
    width: number,
    dashed: boolean,
  ): LayerSpecification[] => {
    const filter: ExpressionSpecification = ['==', ['get', 'state'], state]
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
    return [
      {
        id: `${id}-glow`,
        type: 'line',
        source: SOURCES.highlight,
        filter,
        layout,
        paint: {
          'line-color': HIGHLIGHT_EDGE,
          'line-width': width + 2 * HELPER_CASING_PAD,
          'line-opacity': 0.85,
        },
      },
      {
        id: `${id}-line`,
        type: 'line',
        source: SOURCES.highlight,
        filter,
        layout: dashed ? { 'line-join': 'round' } : layout,
        paint: {
          'line-color': HELPER_COLOUR,
          'line-width': width,
          ...(dashed ? { 'line-dasharray': helperDashes(width) } : {}),
        },
      },
    ]
  }
  layers.push(
    ...helperLine('preview', 'preview', 3, true),
    ...helperLine('preview-mark', 'preview-mark', 5, false),
    ...helperLine('preview-helper', 'preview-helper', 3, true),
  )

  // The field that has the focus or the pointer on it (field-overlay.ts), in the helpers' white on navy. A side is a
  // dashed helper line beside the way, outside the selection's ring, with arrows on it that point away from the way
  // (field-side.ts). A band is a polygon in metres, so its width on the ground is right at every zoom; its label sits
  // in its middle.
  const isField = (state: string): ExpressionSpecification => ['==', ['get', 'state'], state]
  const sideLayout = { 'line-cap': 'round', 'line-join': 'round' } as const
  // the arrow's foot is on the line, so its middle is half its height further out. `icon-offset` takes no array of
  // expressions; between two literal ones it can interpolate.
  const arrowAt = (off: number) => ['literal', [0, -(off + SIDE_ARROW.height / 2)]]
  const arrowOffset = [
    'interpolate',
    ['linear'],
    ['get', 'off'],
    ...[0, 200].flatMap((off) => [off, arrowAt(off)]),
  ] as unknown as ExpressionSpecification
  layers.push(
    ...(['left', 'right'] as const).flatMap((side): LayerSpecification[] => {
      const filter: ExpressionSpecification = [
        'all',
        isField('field-side'),
        ['==', ['get', 'side'], side],
      ]
      // line-offset is positive on the right of the line's direction
      const offset: ExpressionSpecification = ['*', ['get', 'off'], side === 'left' ? -1 : 1]
      return [
        {
          id: `field-side-${side}-casing`,
          type: 'line',
          source: SOURCES.highlight,
          filter,
          layout: sideLayout,
          paint: {
            'line-color': HIGHLIGHT_EDGE,
            'line-width': HELPER_DASHED.width + 2 * HELPER_CASING_PAD,
            'line-offset': offset,
          },
        },
        {
          id: `field-side-${side}-line`,
          type: 'line',
          source: SOURCES.highlight,
          filter,
          layout: { 'line-join': 'round' },
          paint: {
            'line-color': HELPER_COLOUR,
            'line-width': HELPER_DASHED.width,
            'line-dasharray': helperDashes(HELPER_DASHED.width),
            'line-offset': offset,
          },
        },
        {
          // The arrow image points to the left of the line, as the top of an icon on a line does; the right one is
          // turned round, and its offset with it.
          id: `field-side-${side}`,
          type: 'symbol',
          source: SOURCES.highlight,
          filter,
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 80,
            'icon-image': FIELD_SIDE_ARROW,
            'icon-rotation-alignment': 'map',
            'icon-rotate': side === 'right' ? 180 : 0,
            'icon-offset': arrowOffset,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        },
      ]
    }),
    {
      id: 'field-band',
      type: 'fill',
      source: SOURCES.highlight,
      filter: isField('field-band'),
      paint: {
        'fill-color': HELPER_COLOUR,
        'fill-opacity': 0.3,
        'fill-outline-color': HIGHLIGHT_EDGE,
      },
    },
    {
      id: 'field-label',
      type: 'symbol',
      source: SOURCES.highlight,
      filter: isField('field-label'),
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Semibold'],
        'text-size': 12,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': HELPER_COLOUR,
        'text-halo-color': HIGHLIGHT_EDGE,
        'text-halo-width': 2,
      },
    },
  )

  layers.push(...conePreviewLayers(options))

  // The measuring tape (engine.ts startMeasure, measure.ts): a helper, white dashed on a navy casing, so it reads on
  // dark and on light ground and among the lenses' colours, and its distance as white text on a navy halo.
  layers.push(
    {
      id: 'measure-casing',
      type: 'line',
      source: SOURCES.highlight,
      filter: ['==', ['get', 'state'], 'measure-line'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': HIGHLIGHT_EDGE, 'line-width': 5, 'line-opacity': 0.85 },
    },
    {
      id: 'measure-line',
      type: 'line',
      source: SOURCES.highlight,
      filter: ['==', ['get', 'state'], 'measure-line'],
      layout: { 'line-cap': 'butt' },
      paint: { 'line-color': HELPER_COLOUR, 'line-width': 2, 'line-dasharray': [3, 2] },
    },
    {
      id: 'measure-label',
      type: 'symbol',
      source: SOURCES.highlight,
      filter: ['==', ['get', 'state'], 'measure-label'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Semibold'],
        // above the line and over everything else, so the number is readable on a busy map
        'text-size': 15,
        'text-offset': [0, -1.1],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': HELPER_COLOUR,
        'text-halo-color': HIGHLIGHT_EDGE,
        'text-halo-width': 3,
      },
    },
  )

  // --- Points ----------------------------------------------------------------
  // The address plaque: one symbol whose icon stretches to the house number (see point-address below)
  const plaqueLayout = {
    'icon-image': ADDRESS_PLAQUE,
    // upright on the screen when the map is turned or tilted: the plaque and its text
    'icon-rotation-alignment': 'viewport',
    'icon-pitch-alignment': 'viewport',
    'text-rotation-alignment': 'viewport',
    'text-pitch-alignment': 'viewport',
    'icon-text-fit': 'both',
    'icon-text-fit-padding': [2, 4, 2, 4],
    'icon-anchor': 'center',
    'text-field': ['get', 'addr'],
    'text-font': ['Open Sans Semibold'],
    'text-size': 10,
    'text-anchor': 'center',
  } satisfies SymbolLayerSpecification['layout']
  const plaquePaint = {
    'text-color': '#333',
    'text-halo-color': 'rgba(255,255,255,0.7)',
    'text-halo-width': 2.5,
  } satisfies SymbolLayerSpecification['paint']
  // drawn whatever is around it, and taking no room from the others
  const drawnAlways = {
    'icon-allow-overlap': true,
    'icon-ignore-placement': true,
    'text-allow-overlap': true,
    'text-ignore-placement': true,
  } as const
  // A related point: a violet glow under the dot (hover and selection have their ring on top; the address plaque its
  // shadow, highlight-shadow-plaque).
  const plaque: ExpressionSpecification = ['all', ['has', 'addr'], ['!=', ['get', 'addr'], '']]
  const noPlaque: ExpressionSpecification = ['!', plaque]
  layers.push({
    id: 'highlight-halo-points',
    type: 'circle',
    source: SOURCES.points,
    filter: options.icons ? ['all', ['has', 'addr'], noPlaque] : noPlaque,
    paint: { 'circle-radius': 9, 'circle-color': FOCUS, 'circle-opacity': opacity },
  })
  layers.push({
    id: 'focus-halo-points',
    type: 'circle',
    source: SOURCES.points,
    paint: {
      'circle-radius': 16,
      'circle-color': FOCUS,
      'circle-blur': 0.6,
      'circle-opacity': focusOpacity,
    },
  })
  layers.push({
    id: 'edit-halo-points',
    type: 'circle',
    source: SOURCES.points,
    filter: ['has', 'ed'],
    layout: { visibility: shownIn(edits) },
    paint: { 'circle-radius': 9, 'circle-color': EDIT_COLOUR, 'circle-opacity': 0.8 },
  })
  // The shadow around the plaque of a hovered or selected address, as iD's: the plaque's box stretched to the house
  // number as the plaque is, SHADOW_PAD larger on each side. From the active source, like the pin's shadow. Its text
  // is not drawn; it is there so that the box fits it. It takes no room, so it never pushes a plaque away.
  layers.push({
    id: 'highlight-shadow-plaque',
    type: 'symbol',
    source: ACTIVE_SOURCE,
    filter: plaque,
    layout: {
      ...plaqueLayout,
      'icon-image': PLAQUE_SHADOW,
      'icon-text-fit-padding': [2 + SHADOW_PAD, 4 + SHADOW_PAD, 2 + SHADOW_PAD, 4 + SHADOW_PAD],
      ...drawnAlways,
    },
    paint: { 'icon-opacity': activeShadowOpacity, 'text-opacity': 0 },
  })
  // Address nodes are not pins: iD draws a rounded plaque with the house number on the node, at
  // every zoom it draws points (svg/points.js markerPath, svg/labels.js). The plaque is one symbol
  // whose icon stretches to the text (the image is ADDRESS_PLAQUE in packages/shell/src/images.ts).
  // Maid differs from iD here: a plaque shows only together with its number. Where numbers would
  // overlap (a row of houses), iD keeps every plaque and drops the text, which leaves empty white
  // cards. Here the whole plaque gives way and the address stays a small dot, which the plaque
  // covers where it is drawn. An address without a number or name is a dot only.
  layers.push({
    id: 'point-address-dot',
    type: 'circle',
    source: SOURCES.points,
    filter: ['has', 'addr'],
    paint: POINT_DOT_PAINT,
  })
  // the plaques from OSM 18, below that the address is the hint dot above
  layers.push({
    id: 'point-address',
    type: 'symbol',
    source: SOURCES.points,
    filter: plaque,
    minzoom: VERTEX_ZOOM,
    layout: {
      ...plaqueLayout,
      // neither is optional: the icon and the text are placed together or not at all
      'icon-allow-overlap': false,
      'text-allow-overlap': false,
      'symbol-sort-key': 1,
    },
    paint: plaquePaint,
  })
  // The plaque of a hovered or selected address is always drawn, over the plaques around it, also where it gave way to
  // a neighbour's: its shadow (highlight-shadow-plaque) always has a plaque in it. From the active source, as the pins.
  layers.push({
    id: 'active-point-address',
    type: 'symbol',
    source: ACTIVE_SOURCE,
    filter: plaque,
    layout: { ...plaqueLayout, ...drawnAlways },
    paint: plaquePaint,
  })
  // As in iD the pin is the point: from PIN_ZOOM on every point is a pin, none is thinned out and
  // no dot is drawn under it. Further out, where pins would cover the map (iD hides all points
  // beyond a count there), a point is a small dot; the hovered or selected one still shows its pin.
  layers.push({
    id: 'point-dot',
    type: 'circle',
    source: SOURCES.points,
    filter: ['!', ['has', 'addr']],
    // without icons there are no pins, so the dots stay at every zoom
    ...(options.icons && options.pins !== 'all'
      ? { maxzoom: PIN_ZOOM }
      : { maxzoom: options.icons ? 0.1 : 24 }),
    paint: POINT_DOT_PAINT,
  })
  if (options.icons) {
    layers.push({
      id: 'point-pin',
      type: 'symbol',
      source: SOURCES.points,
      filter: ['!', ['has', 'addr']],
      ...(options.pins === 'all' ? {} : { minzoom: PIN_ZOOM }),
      layout: {
        // one image per preset icon, pin and icon drawn together (see the app's image resolver)
        'icon-image': ['concat', 'pin-', ['coalesce', ['get', 'icon'], 'none']],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'icon-anchor': 'bottom',
        // every pin is drawn; a pin further down the screen is in front, as iD sorts them
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-padding': 0,
        'symbol-z-order': 'viewport-y',
      },
    })
    // The hovered or selected point always shows its pin, also where pins are thinned out for
    // room; its outline is drawn on top (selectionOutlineLayers). The pin is drawn from the active source, which
    // holds only those points (engine.ts `syncActive`): no feature state, so MapLibre asks for the pins of a few
    // points, not of every point from the zoom where the layer starts (see docs/research/performance-2026-10-13.md).
    // Each copy says whether it is selected (`sel`), so the outline is stronger for the selection than for the hover.
    // the focus glow behind a pin's head (a point of the relation that is drawn as a pin)
    layers.push({
      id: 'focus-halo-pin',
      type: 'circle',
      source: SOURCES.points,
      filter: ['!', ['has', 'addr']],
      paint: {
        'circle-radius': 22,
        'circle-translate': [0, -15],
        'circle-blur': 0.5,
        'circle-color': FOCUS,
        'circle-opacity': focusOpacity,
      },
    })
    layers.push({
      id: 'active-point-pin',
      type: 'symbol',
      source: ACTIVE_SOURCE,
      filter: ['!', ['has', 'addr']],
      layout: {
        'icon-image': ['concat', 'pin-', ['coalesce', ['get', 'icon'], 'none']],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
    })
  }

  // the labels of points, under their pin
  if (options.labels) {
    const text = {
      'text-font': ['Open Sans Semibold'],
      'text-field': ['get', 'name'] satisfies ExpressionSpecification,
      'text-size': 12,
    }
    const paint = {
      'text-color': '#333',
      'text-halo-color': 'rgba(255,255,255,0.7)',
      'text-halo-width': 2.5,
    }
    layers.push({
      id: 'label-point',
      type: 'symbol',
      source: SOURCES.points,
      filter: ['has', 'name'],
      layout: {
        ...text,
        'text-size': 10,
        'text-anchor': 'top',
        'text-offset': [0, 0.3],
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
      },
      paint,
    })
  }
  // The guide lines of a constraint (ADR 0011): a helper, white dashed on a navy casing (docs/design/map-highlights.md).
  // Last in the list, so they draw above the OSM data and the labels. Not in interactiveLayerIds: a guide never takes
  // the pointer. Their labels (a length in metres, engine.setGuides) are points of the same source.
  layers.push(
    {
      id: 'guides-casing',
      type: 'line',
      source: SOURCES.guides,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': HIGHLIGHT_EDGE,
        'line-width': 1.5 + 2 * HELPER_CASING_PAD,
        'line-opacity': 0.85,
      },
    },
    {
      id: 'guides',
      type: 'line',
      source: SOURCES.guides,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': HELPER_COLOUR, 'line-width': 1.5, 'line-dasharray': [4, 3] },
    },
    {
      id: 'guides-label',
      type: 'symbol',
      source: SOURCES.guides,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Semibold'],
        'text-size': 12,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': HELPER_COLOUR,
        'text-halo-color': HIGHLIGHT_EDGE,
        'text-halo-width': 2,
      },
    },
  )
  return layers
}

/**
 * The outline of the selected lines (build.ts wayOutline): a ring around the way, in the selection's cyan between dark
 * edges, drawn on top of everything (SelectionOutline.tsx), the lens and module layers included. The halo under
 * the line (highlight-halo) is hidden where a lens draws its own lines on and beside the way, and a short way among
 * them could not be told (Tobias, 2026-12-10). A ring and not a band: the lens's colours inside it stay readable.
 * `line-gap-width` makes the ring, and round caps close it at the ends, so the ends of the way show too.
 * The gap is the road's casing and 8 px on each side: wide enough for the side lines the lenses draw at the edge of
 * the road (module-bike-infrastructure sideOffset, module-parking sideOffset up to zoom 17).
 */
export const SELECTION_OUTLINE_LAYER_IDS = [
  'selection-outline-edge',
  'selection-outline',
  'selection-outline-area-edge',
  'selection-outline-area',
  'selection-outline-vertex-edge',
  'selection-outline-vertex',
  'selection-outline-dot-edge',
  'selection-outline-dot',
  'selection-outline-pin',
  // one way's hull, where its gap ring would cross itself (way-hull.ts)
  'selection-outline-hull-edge',
  'selection-outline-hull',
] as const
/** A hovered feature's outline: the selection's, at this opacity (the feature's `hover` property, engine.ts) */
const HOVER_OUTLINE_OPACITY = 0.5
/** An area's band: this far outside the area's edge, so the edge itself stays visible and sharp */
const AREA_BAND_GAP = 3
/** The inner radius of the ring around a vertex or a dot */
const nodeRingRadius = (plus = 0): ExpressionSpecification => [
  'step',
  ['zoom'],
  7 + plus,
  16,
  10 + plus,
]

/**
 * With icons, a hovered or selected point always shows its pin (active-point-pin, at every zoom), so its outline is the
 * pin's; without icons it stays a dot, with a ring.
 */
export function selectionOutlineLayers(options: { icons: boolean }): LayerSpecification[] {
  // as way-hull.ts outlineGap, which the hull of a sharply bent way is made with
  const gap: ExpressionSpecification = ['max', ['+', ['get', 'cw'], 16], 20]
  const state = (value: string): ExpressionSpecification => ['==', ['get', 'state'], value]
  // hover and selection: one shape at one place, the hover fainter
  const strength = (selected: number): ExpressionSpecification => [
    'case',
    ['boolean', ['get', 'hover'], false],
    selected * HOVER_OUTLINE_OPACITY,
    selected,
  ]
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  // An area's band runs outside its rings (build.ts areaOutline orients them so), mitred so its corners point at the
  // area's corners. The band is RING_EDGE_WIDTH wide, AREA_BAND_GAP off the edge. Positive is outside here, while the
  // area layers offset inside with a positive value: MapLibre rewinds polygons for its tiles, and not lines.
  const areaOffset = AREA_BAND_GAP + RING_EDGE_WIDTH / 2
  const areaLayout = { 'line-join': 'miter', 'line-miter-limit': 4 } as const
  // A node's ring: a circle stroked outside its radius, with no fill (circle-opacity is the fill only).
  const nodeRing = (
    id: string,
    kind: 'vertex' | 'point',
    radius: number | ExpressionSpecification,
    colour: string,
    width: number,
    visible: boolean,
    selected = 1,
  ): LayerSpecification => ({
    id,
    type: 'circle',
    source: SOURCES.highlight,
    filter: ['all', state('outline-node'), ['==', ['get', 'kind'], kind]],
    ...(visible ? {} : { layout: { visibility: 'none' } }),
    paint: {
      'circle-radius': radius,
      'circle-opacity': 0,
      'circle-stroke-color': colour,
      'circle-stroke-width': width,
      'circle-stroke-opacity': strength(selected),
      'circle-pitch-alignment': 'viewport',
    },
  })
  // the hue sits in the middle of the edge's band: its radius is the edge's plus the edge's own width (1.25 px)
  const HUE_IN = (RING_EDGE_WIDTH - RING_HUE_WIDTH) / 2
  return [
    {
      id: SELECTION_OUTLINE_LAYER_IDS[0],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline'),
      layout,
      paint: {
        'line-color': HOVER_EDGE,
        'line-width': RING_EDGE_WIDTH,
        'line-gap-width': gap,
        'line-opacity': strength(0.9),
      },
    },
    {
      id: SELECTION_OUTLINE_LAYER_IDS[1],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline'),
      layout,
      paint: {
        'line-color': HOVER,
        'line-width': RING_HUE_WIDTH,
        'line-gap-width': ['+', gap, 1],
        'line-opacity': strength(1),
      },
    },
    {
      id: SELECTION_OUTLINE_LAYER_IDS[2],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline-area'),
      layout: areaLayout,
      paint: {
        'line-color': HOVER_EDGE,
        'line-width': RING_EDGE_WIDTH,
        'line-offset': areaOffset,
        'line-opacity': strength(0.9),
      },
    },
    {
      id: SELECTION_OUTLINE_LAYER_IDS[3],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline-area'),
      layout: areaLayout,
      paint: {
        'line-color': HOVER,
        'line-width': RING_HUE_WIDTH,
        'line-offset': areaOffset,
        'line-opacity': strength(1),
      },
    },
    nodeRing(
      SELECTION_OUTLINE_LAYER_IDS[4],
      'vertex',
      nodeRingRadius(),
      HOVER_EDGE,
      RING_EDGE_WIDTH,
      true,
      0.9,
    ),
    nodeRing(
      SELECTION_OUTLINE_LAYER_IDS[5],
      'vertex',
      nodeRingRadius(HUE_IN),
      HOVER,
      RING_HUE_WIDTH,
      true,
    ),
    // points without icons: dots
    nodeRing(
      SELECTION_OUTLINE_LAYER_IDS[6],
      'point',
      nodeRingRadius(),
      HOVER_EDGE,
      RING_EDGE_WIDTH,
      !options.icons,
      0.9,
    ),
    nodeRing(
      SELECTION_OUTLINE_LAYER_IDS[7],
      'point',
      nodeRingRadius(HUE_IN),
      HOVER,
      RING_HUE_WIDTH,
      !options.icons,
    ),
    // points with icons: the ring follows the pin, tip included. From the active source, which holds the hovered and
    // selected points with their pins (engine.ts syncActive), each saying whether it is selected (`sel`). As the pin,
    // the image stands on the node; it is the pin grown by SHADOW_PAD, so it is moved down by as much.
    {
      id: SELECTION_OUTLINE_LAYER_IDS[8],
      type: 'symbol',
      source: ACTIVE_SOURCE,
      filter: ['!', ['has', 'addr']],
      layout: {
        visibility: options.icons ? 'visible' : 'none',
        'icon-image': PIN_OUTLINE,
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'icon-anchor': 'bottom',
        'icon-offset': [0, SHADOW_PAD],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
      paint: {
        'icon-opacity': ['case', ['boolean', ['get', 'sel'], false], 1, HOVER_OUTLINE_OPACITY],
      },
    },
    // A way whose gap ring would cross itself gets its hull instead, as lines at the ring's distances (way-hull.ts):
    // one way, one ring. Two ways that meet still cross, each its own ring.
    {
      id: SELECTION_OUTLINE_LAYER_IDS[9],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline-hull-edge'),
      layout,
      paint: {
        'line-color': HOVER_EDGE,
        'line-width': RING_EDGE_WIDTH,
        'line-opacity': strength(0.9),
      },
    },
    {
      id: SELECTION_OUTLINE_LAYER_IDS[10],
      type: 'line',
      source: SOURCES.highlight,
      filter: state('outline-hull'),
      layout,
      paint: {
        'line-color': HOVER,
        'line-width': RING_HUE_WIDTH,
        'line-opacity': strength(1),
      },
    },
  ]
}

/** Layers a pointer can hit, in iD's picking priority: vertex, point, line, area */
export function interactiveLayerIds(layers: LayerSpecification[]) {
  const wanted =
    /^(highlight-vertex|vertex|point-pin|point-dot|point-address|line-(casing|stroke)(-dashed)?--?\d|area-stroke|area-fill)/ // also matches the `--edit` twins
  return layers.filter((l) => wanted.test(l.id)).map((l) => l.id)
}
