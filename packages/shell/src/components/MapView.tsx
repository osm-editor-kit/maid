import 'maplibre-gl/dist/maplibre-gl.css'
import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { device, m, mapLibreLocale } from '@osm-editor-kit/maid-i18n'
import { NOTES_LAYER_IDS } from '@osm-editor-kit/maid-module-notes'
import {
  hoverPhotoHit,
  openPhotoHit,
  photoAtPointer,
} from '@osm-editor-kit/maid-module-street-imagery'
import {
  buildLayers,
  dashPatterns,
  interactiveLayerIds,
  modifiersOf,
  ModuleLayers,
  SelectionOutline,
  NO_MODIFIERS,
  OsmLayers,
  type MaidEngine,
  type LayerOptions,
} from '@osm-editor-kit/maid-renderer'
import {
  getSettings,
  notify,
  settingsActions,
  setBearing,
  onWayHeadingWanted,
  setPitch,
  setWayHeading,
  wayHeadingWanted,
} from '@osm-editor-kit/maid-ui'
import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import {
  Map,
  type MapEvent,
  type MapLayerMouseEvent,
  type MapTouchEvent,
  type ViewStateChangeEvent,
} from 'react-map-gl/maplibre'
import { exposeBenchApi } from '../bench'
import { drawClick, drawKindOf } from '../drawing'
import { addPointWithFavourite, giveFavouriteTagsToNode } from '../favourites'
import { backgroundSourceOnMap } from '../imagery-used'
import { installMarkerImages } from '../images'
import { loadPresetsAfterReady, preloadAfterFirstSettle } from '../lazy-chunks'
import { closeLockedBubble, openLockedBubble } from '../locked-bubble'
import { LongPress } from '../long-press'
import { markNewFeature } from '../new-feature'
import { useSelection, useSelectionMirror } from '../selection'
import { useEngine, useShell } from '../shell-context'
import { dropStack, setStack } from '../stack'
import { normaliseBearing } from '../url/bearing'
import { appUrl } from '../url/public-url'
import { useCameraParam } from '../url/state'
import { moveSource, shouldStoreMove, startCamera } from '../url/view'
import { FavouriteHint } from './FavouriteHint'
import { FollowLocation } from './FollowLocation'
import { LockedBubble } from './LockedBubble'
import { MapContextMenu, type MenuPlace } from './MapContextMenu'
import { MeasureLoupe } from './MeasureLoupe'
import { MoveHandle } from './MoveHandle'
import { OperationConfirmDialog } from './OperationConfirmDialog'
import { PasteTagsDialog } from './PasteTagsDialog'
import { RotateHandle } from './RotateHandle'
import { StackPicker } from './StackPicker'

/** No basemap: the benchmark compares how editors draw OSM data, not imagery. */
const EMPTY_STYLE: StyleSpecification = {
  version: 8,
  glyphs: appUrl('fonts/{fontstack}/{range}.pbf'),
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#000' } }],
}

const FALLBACK_CAMERA = { zoom: 17, lat: 52.389, lng: 13.4 }
/** The last position is stored once the map has rested this long, not on every move (ms) */
const LAST_VIEW_DELAY = 1000

let lastTileCheck = 0
/** The vertex that is being dragged, if any. Not React state: it changes on every pointer event. */
let dragging: string | null = null
/** When a click last went to the drawing tool or to a measure: the double click that follows is not for the map */
let lastDrawClick = 0
let zoomGuardTimer: ReturnType<typeof setTimeout> | undefined

type Point = { x: number; y: number }

/** A keyboard in a text field keeps its own keys, as the editor's shortcuts do */
function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  )
}

/**
 * Where the menu key opens the edit menu: the middle of the selection on screen, as iD opens it
 * at the pointer, which a key does not have. With nothing selected, the middle of the map.
 */
/**
 * The engine is made outside React and these are its settable fields. They are set here, in functions
 * of their own, because the engine comes from a hook now and the React Compiler does not accept a
 * write to a value a hook returned inside a component.
 */
function setEngineHooks(
  engine: MaidEngine,
  hooks: Pick<MaidEngine['options'], 'onStyleChange' | 'prepare'>,
) {
  engine.options.onStyleChange = hooks.onStyleChange
  engine.options.prepare = hooks.prepare
}
function setEnginePointer(engine: MaidEngine, pointer: MaidEngine['pointer']) {
  engine.pointer = pointer
}

function keyMenuPlace(engine: MaidEngine) {
  const map = engine.map
  if (!map) return null
  const locs: [number, number][] = []
  for (const id of engine.selection) {
    if (id.startsWith('n')) {
      const loc = engine.data.node(id)?.loc
      if (loc) locs.push(loc)
    } else if (id.startsWith('w')) {
      for (const n of new Set<string>(engine.data.way(id)?.nodes ?? [])) {
        const loc = engine.data.node(n)?.loc
        if (loc) locs.push(loc)
      }
    }
  }
  const centre = map.getCenter()
  const [lon, lat] = locs.length
    ? [
        locs.reduce((sum, l) => sum + l[0], 0) / locs.length,
        locs.reduce((sum, l) => sum + l[1], 0) / locs.length,
      ]
    : [centre.lng, centre.lat]
  const point = map.project([lon, lat])
  const box = map.getCanvas().getBoundingClientRect()
  return {
    x: box.left + point.x,
    y: box.top + point.y,
    lon,
    lat,
    ground: engine.selection.length === 0,
  }
}

export function MapView() {
  const shell = useShell()
  const { config, editor, engine } = shell
  const [cameraParam, setCameraParam] = useCameraParam()
  // flat unless a module allows a tilt (`map.view`, e.g. the terrain module's 3D view): the largest maximum wins
  const viewItems = useExtensionPoint(editor, 'map.view')
  const maxPitch = Math.max(0, ...viewItems.map((item) => item.maxPitch))
  const { ids: selectedIds, select } = useSelection()
  // the URL's `id` mirrors the engine's selection (the one writer), and a change of `id` selects in the engine
  useSelectionMirror(engine)
  // Dash patterns are discovered as data arrives; the layers list them in their expressions.
  // MapLibre's own texts (the attribution control) use the visit's language. They are read once, because the map is made once
  const [mapLocale] = useState(mapLibreLocale)
  const [dashes, setDashes] = useState(() => new globalThis.Map(dashPatterns))
  const [cursor, setCursor] = useState('grab')
  // Where the pointer was last, for a module mode's release, which the map sends without a place (touch end). Per map.
  const modulePointer = useRef({ lng: 0, lat: 0 })
  // The long press of one finger, owned by this map (long-press.ts). What it does is decided at the touch down:
  // 'shift' (a drawing mode, or a selected vertex being dragged) or 'menu' (the edit menu, as in iD).
  const [longPress] = useState(() => new LongPress())
  const touchHold = useRef<'shift' | 'menu' | undefined>(undefined)
  // a long press holds Shift until its finger lifts: the keys of every pointer event keep it (keysOf)
  const shiftHeld = useRef(false)
  // the touch that ended a long press sends a click, which is not the map's: handleClick takes it away once
  const afterHold = useRef(false)
  // A module mode gives the cursor of the map while it is on (the engine does not write it: this is the one writer)
  const moduleMode = useEngine((e) => e.moduleMode)
  const mode = useEngine((e) => e.mode)
  const measuring = useEngine((e) => e.measuring)
  const selectionOnly = useEngine((e) => e.selectionOnly)
  const [zoomGuard, setZoomGuard] = useState(false)
  const [menu, setMenu] = useState<MenuPlace | null>(null)
  // the magnifier of a measure is drawn with the background: none without one (MeasureLoupe). `?loupe=blank`
  // (config.blankLoupe) draws it with an empty style, for the browser check, which has no imagery
  const blankLoupe = config.blankLoupe
  const background = measuring ? backgroundSourceOnMap(editor) : undefined
  // a stack's pill is for a plain click in browse mode: a draw, a move, a rotation or a measure ends it
  useEffect(() => {
    if (mode !== 'browse' || measuring) dropStack()
  }, [mode, measuring])

  // what the last position needs to know about the moves of the map (view.ts)
  const loaded = useRef(false)
  const resized = useRef(false)
  const storeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // whether the link named a place: without one, the features of `id` are shown (iD's `zoomToEntities(ids, !q.map)`)
  const [startWithoutMap] = useState(cameraParam === null)
  // the link's features, as at mount: the URL mirror may drop ids that are not loaded before the map is up
  const [startIds] = useState(selectedIds)
  // Start position: the `map` parameter (or iD's `#map=` hash), else the last position, else a default.
  const [initialCamera] = useState(() =>
    startCamera({
      url: cameraParam ?? config.camera,
      stored: getSettings().lastView,
      fallback: FALLBACK_CAMERA,
    }),
  )

  const options: LayerOptions = {
    // a measure shows the wireframe, so lines and areas do not hide the ground (Tobias, 2026-12-15); the display itself
    // (URL, settings, W) stays, and comes back when the measure ends however it ends
    display: useEngine((e) => (e.measuring ? 'wireframe' : e.display)),
    labels: config.labels,
    icons: config.icons,
    pins: config.pins,
    lineFocus: config.lineFocus,
    lat: initialCamera.lat,
    dashes,
    selectionOnly,
    selectTwins: useEngine((e) => e.selectTwins),
  }
  // The layers the engine picks from. Not the Map's interactiveLayerIds: the engine picks on every pointer
  // move (pick.ts), and react-map-gl would query the same layers again on each event.
  const interactive = interactiveLayerIds(buildLayers(options))
  const drawing = drawKindOf(mode)

  const handleLoad = (event: MapEvent) => {
    const map = event.target
    loaded.current = true
    setBearing(map.getBearing())
    setPitch(map.getPitch())
    // Marker images are made when MapLibre asks for them, while it lays out a tile (see images.ts): no `prepare`
    installMarkerImages(map)
    setEngineHooks(engine, {
      onStyleChange: () => setDashes(new globalThis.Map(dashPatterns)),
    })
    engine.attach(map)
    engine.setSelected(selectedIds)
    showStartSelection(engine, startIds, startWithoutMap)
    // The debug handles (window.__bench, window.__maid): dev builds and the builds that measure (VITE_BENCH=1).
    // Any other build drops this call and bench.ts with it (see the comment in bench.ts).
    if (import.meta.env.DEV || import.meta.env.VITE_BENCH === '1') {
      exposeBenchApi(shell, map, { select })
    }
    // the presets (the schema's data and the country data, a chunk of their own) are made after the first picture,
    // once the journal has looked for stored edits (`ready` is that): their pins and icons are filled in when they come
    loadPresetsAfterReady(shell)
    // the chunks for the inspector, the panels and the dock: after the first view is drawn, in idle time
    void preloadAfterFirstSettle(engine)
  }
  // The selected way's direction on screen, for the inspector's side columns. Only while one of them is shown
  // (wayHeadingWanted): the engine's call is not made on every frame of a move when nobody reads it.
  const refreshWayHeading = () => {
    if (wayHeadingWanted()) setWayHeading(engine.selectedWayHeading())
  }
  const handleMove = (event: ViewStateChangeEvent) => {
    // a rotation of a direction starts again from the next pointer position (transform.ts viewChanged)
    engine.transform.viewChanged()
    // the turn and the way's heading on the same frame, so the compass and the side piece never differ
    setBearing(event.viewState.bearing)
    // the inspector's side columns turn their piece of the way with the map (way-heading.ts; set only on a change)
    refreshWayHeading()
    // load while moving, but not on every frame
    const now = performance.now()
    if (now - lastTileCheck < 100) return
    lastTileCheck = now
    engine.loadVisibleTiles()
  }
  // the compass shows while the map is turned, and its needle turns with the map
  const handleRotate = (event: ViewStateChangeEvent) => {
    setBearing(event.viewState.bearing)
  }
  // the compass shows while the map is tilted too, with the needle leaning back
  const handlePitch = (event: ViewStateChangeEvent) => {
    setPitch(event.viewState.pitch)
  }
  const handleResize = () => {
    resized.current = true
  }
  const handleMoveEnd = (event: ViewStateChangeEvent) => {
    refreshWayHeading()
    engine.loadVisibleTiles()
    engine.refreshForView()
    const { zoom, latitude, longitude, bearing, pitch } = event.viewState
    const turn = normaliseBearing(bearing)
    // OSM zoom (256px tiles) is MapLibre zoom plus one; the turn and the tilt are in the URL when they are not zero
    void setCameraParam({ zoom: zoom + 1, lat: latitude, lng: longitude, bearing: turn, pitch })
    // the last position: the person's moves, stored once the map rests (view.ts). Storage keeps OSM zoom.
    const source = moveSource({
      loaded: loaded.current,
      gesture: event.originalEvent !== undefined,
      resized: resized.current,
    })
    resized.current = false
    if (!shouldStoreMove(source)) return
    clearTimeout(storeTimer.current)
    storeTimer.current = setTimeout(
      () =>
        settingsActions.setLastView({
          lng: longitude,
          lat: latitude,
          zoom: zoom + 1,
          bearing: turn,
        }),
      LAST_VIEW_DELAY,
    )
  }
  // --- pointer: the same for the mouse and for one finger ---

  /** The keys of a pointer event. While a long press holds Shift, it is held on top of the keys of the event. */
  const keysOf = (event: {
    shiftKey: boolean
    altKey: boolean
    ctrlKey: boolean
    metaKey: boolean
  }) => (shiftHeld.current ? { ...modifiersOf(event), shift: true } : modifiersOf(event))
  /** The long press is over: Shift is let go, and the drawing or the drag reads the keys of the pointer again */
  const endShiftHold = () => {
    shiftHeld.current = false
    engine.setModifiers({ ...engine.modifiers, shift: false })
  }

  const press = (event: { point: Point; preventDefault: () => void }) => {
    if (mode !== 'browse' || engine.measuring) return
    const id = engine.pick(event.point, interactive)
    if (!engine.isDraggable(id)) return
    event.preventDefault() // keeps MapLibre from panning the map with this drag
    dragging = id
    // the pill is for the place of a click: a dragged node leaves it behind
    setStack(null)
    setCursor('grabbing')
  }
  /**
   * Alt or Control with a press on open map turns the map, as in Rapid. The press is taken, so that
   * MapLibre does not pan with the drag. On a Mac Control is also the right click: its press turns
   * the map, and the edit menu does not open for it (handleContextMenu). A press on a feature is
   * left to press(): Alt drags a node free there, and Control opens the menu.
   */
  const startTurnOnOpenMap = (event: MapLayerMouseEvent) => {
    const { altKey, ctrlKey } = event.originalEvent
    if (!altKey && !ctrlKey) return false
    if (mode !== 'browse' || engine.measuring) return false
    if (engine.pick(event.point, interactive)) return false
    event.preventDefault()
    engine.startTurn(event.point)
    setCursor('grabbing')
    return true
  }
  /**
   * Only the primary button starts a drag. A right click, or Control and a click on a Mac, opens
   * the edit menu: a preventDefault on their press would stop MapLibre from sending the
   * contextmenu event, so the menu would not open on a point, a vertex or a node of a line.
   */
  const handleMouseDown = (event: MapLayerMouseEvent) => {
    if (event.originalEvent.button !== 0) return
    engine.setModifiers(keysOf(event.originalEvent))
    // a module mode (rerouting) takes the pointer: a press on one of its handles starts a drag, not a pan
    if (engine.moduleMode) {
      modulePointer.current = { lng: event.lngLat.lng, lat: event.lngLat.lat }
      if (engine.moduleModePress(event.point, event.lngLat.lng, event.lngLat.lat))
        event.preventDefault()
      return
    }
    if (startTurnOnOpenMap(event)) return
    if (!event.originalEvent.ctrlKey) press(event)
  }
  const release = () => {
    if (engine.moduleMode) {
      engine.moduleModeRelease(modulePointer.current.lng, modulePointer.current.lat)
      return
    }
    if (engine.turning) {
      engine.endTurn()
      setCursor('grab')
      return
    }
    if (!dragging) return
    dragging = null
    setCursor('grab')
    // a connection leaves the node that survives selected, as iD does
    void engine.endDrag().then((result) => {
      if (result.selected) select(result.selected)
    })
  }
  const movePointer = (event: {
    point: Point
    lngLat: { lng: number; lat: number }
    originalEvent: MouseEvent | TouchEvent
  }) => {
    const { lng, lat } = event.lngLat
    // keys that act where the pointer is (paste, Space while drawing) read this
    setEnginePointer(engine, { point: event.point, lon: lng, lat, layers: interactive })
    // the keys of this event: a drawn node and a dragged vertex take them (engine.modifiers)
    engine.setModifiers(keysOf(event.originalEvent))
    if (engine.moduleMode) {
      modulePointer.current = { lng, lat }
      engine.moduleModeMove(event.point, lng, lat)
      return
    }
    // a turn with the mouse takes the pointer's moves, and nothing else
    if (engine.turning) {
      engine.moveTurn(event.point)
      return
    }
    // a measure follows the pointer and takes nothing else
    if (engine.measuring) {
      engine.measureMove(lng, lat, 'touches' in event.originalEvent)
      return
    }
    if (dragging) {
      // the dragged node snaps to what is under the pointer, unless Alt is held
      engine.dragTo(dragging, lng, lat, {
        point: event.point,
        layers: interactive,
        free: event.originalEvent.altKey,
      })
      setCursor(engine.dragRefusal ? 'not-allowed' : 'grabbing')
    } else if (drawing) engine.draw.move(event.point, interactive)
    // a finger on the map pans it: under it the ground stays put, and a turn by it would turn the selection with the
    // map. On a touch screen the move handle and the rotate handle give the transform its places (RotateHandle.tsx).
    else if ((mode === 'move' || mode === 'rotate') && !('touches' in event.originalEvent))
      engine.transform.move(lng, lat)
  }
  /** Whether a note or a marker of a module is at the place: it takes the click itself, with its own handler */
  const noteAt = (map: MapLayerMouseEvent['target'], point: Point) => {
    // the notes' markers, and the layers a module says take their clicks (`map.content` clickLayers: MapRoulette)
    const moduleClickLayers = editor
      .registry('map.content')
      .list()
      .flatMap((item) => item.clickLayers ?? [])
    const layers = [...NOTES_LAYER_IDS, ...moduleClickLayers].filter((layer) => map.getLayer(layer))
    return layers.length > 0 && map.queryRenderedFeatures([point.x, point.y], { layers }).length > 0
  }
  /**
   * The photo that a click at the place opens, for the click and the hover alike. A photo's dot comes before notes and
   * features, its ring or cone after them (photo-pick.ts in the photos module).
   */
  const photoToOpen = (map: MapLayerMouseEvent['target'], point: Point, onFeature: boolean) => {
    const touch = device().input === 'touch'
    const photo = photoAtPointer(map, point, { mapTakes: onFeature, touch })
    // the notes are asked only where a photo is: this runs on every pointer move
    if (!photo || onFeature || !noteAt(map, point)) return photo
    return photoAtPointer(map, point, { mapTakes: true, touch })
  }
  const handleMouseMove = (event: MapLayerMouseEvent) => {
    // a handle drag of a module mode whose button went up off the map ends here, where the pointer is
    if (engine.moduleModeDragging && event.originalEvent.buttons === 0) {
      modulePointer.current = { lng: event.lngLat.lng, lat: event.lngLat.lat }
      release()
    }
    // a turn whose release was not seen on the map (the button went up off it) ends here
    if (engine.turning && event.originalEvent.buttons === 0) release()
    movePointer(event)
    // a module mode has the cursor (see `moduleMode` above)
    if (engine.moduleMode || dragging || engine.turning || mode !== 'browse' || engine.measuring) {
      hoverPhotoHit(null)
      return
    }
    // a read-only feature answers the pointer too: its hover halo and the help cursor, as a click opens its bubble
    const { id, locked } = engine.pickWithLocked(event.point, interactive)
    // where a click opens a photo, the feature under it is not marked
    const photo = photoToOpen(event.target, event.point, (id ?? locked) !== null)
    // a finger has no hover: the move that a tap sends would leave the mark there
    hoverPhotoHit(device().input === 'touch' ? null : photo)
    engine.setHover(photo ? null : (id ?? locked))
    setCursor(photo || id ? 'pointer' : locked ? 'help' : 'grab')
  }
  /**
   * A right click, or a long press on a touch screen, opens the edit menu, as in iD: on a
   * feature that is not selected it selects that feature first, and a feature in the
   * selection keeps the selection. On open ground nothing is selected or cleared: the menu
   * only has "Paste", and without anything to paste there is no menu. Not while drawing or
   * moving. The pick is the one of a click: same layers, same tolerance.
   */
  const openMenu = (point: Point, lngLat: { lng: number; lat: number }, screen: Point) => {
    if (mode !== 'browse' || engine.measuring) return
    const ids = engine.pickAll(point, interactive)
    const id = ids[0] ?? null
    if (id && !selectedIds.includes(id)) select(id)
    if (ids.length > 1) setStack({ lon: lngLat.lng, lat: lngLat.lat, ids })
    else setStack(null)
    setMenu({
      x: screen.x,
      y: screen.y,
      lon: lngLat.lng,
      lat: lngLat.lat,
      ground: !id,
      features: ids.length > 1 ? ids : undefined,
      pointer: true,
    })
  }
  // The menu button beside the move handle (MoveHandle.tsx) opens the menu for the selection, below the button
  const openHandleMenu = (screen: Point) => {
    const place = keyMenuPlace(engine)
    if (!place || engine.mode !== 'browse') return
    setStack(null)
    setMenu({ ...place, ...screen })
  }
  // The selected way's direction on screen, for the inspector's side columns: again on every change of the engine
  // (the selection, an edit of the way) and when a side column appears (way-heading.ts); the map's moves set it in
  // handleMove
  useEffect(() => {
    const update = () => {
      if (wayHeadingWanted()) setWayHeading(engine.selectedWayHeading())
    }
    update()
    const stop = engine.subscribe(update)
    const stopWanted = onWayHeadingWanted(update)
    return () => {
      stop()
      stopWanted()
    }
  }, [engine])
  // While rotating, two fingers turn the selection (RotateHandle.tsx), not the map; a pinch still zooms
  useEffect(() => {
    const map = engine.map
    if (!map) return
    if (mode === 'rotate') map.touchZoomRotate.disableRotation()
    else map.touchZoomRotate.enableRotation()
  }, [engine, mode])
  // The menu key (iD's "ContextMenu" key) opens the menu for the selection. A window listener,
  // as the editor's other keys are; the menu's state lives here.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' || isTyping(event.target)) return
      event.preventDefault() // not the browser's own menu
      if (engine.mode === 'browse') setMenu(keyMenuPlace(engine))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [engine])
  // A module's handle drag ends on a button up anywhere: the map sees no up when the pointer left it during the drag.
  // The session ignores a release that has no drag, so the map's own release (which comes first) makes this a no-op.
  useEffect(() => {
    const onUp = () => {
      if (engine.moduleModeDragging)
        engine.moduleModeRelease(modulePointer.current.lng, modulePointer.current.lat)
    }
    window.addEventListener('mouseup', onUp)
    return () => window.removeEventListener('mouseup', onUp)
  }, [engine])
  // The modifier keys, for drawing and dragging (engine.modifiers). A key pressed in a text field is the field's, so a
  // keydown there is left alone; a key that goes up is always read, so none stays held. A blur clears them and the guides.
  useEffect(
    function trackModifierKeys() {
      const onKey = (event: KeyboardEvent) => {
        if (event.type === 'keydown' && isTyping(event.target)) return
        // a finger held for Shift (long press) stays Shift when a key of a hardware keyboard goes up or down
        const keys = modifiersOf(event)
        engine.setModifiers(shiftHeld.current ? { ...keys, shift: true } : keys)
      }
      const onBlur = () => {
        engine.setModifiers(NO_MODIFIERS)
        engine.setGuides([])
      }
      window.addEventListener('keydown', onKey)
      window.addEventListener('keyup', onKey)
      window.addEventListener('blur', onBlur)
      return () => {
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('keyup', onKey)
        window.removeEventListener('blur', onBlur)
      }
    },
    [engine],
  )
  // Escape cancels a measure. It is taken in the capture phase on the window, so the editor's own
  // Escape (useShortcuts: it clears the selection) does not see it. The selection stays.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !engine.measuring) return
      event.preventDefault()
      event.stopPropagation()
      engine.cancelMeasure()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [engine.measuring, engine])
  const handleContextMenu = (event: MapLayerMouseEvent) => {
    event.originalEvent.preventDefault() // not the browser's own menu
    // A finger that is held has its own long press (handleTouchStart). MapLibre sends this event after the same delay
    // on a touch screen: a Shift hold never opens the menu, and a menu that the press already opened is not opened twice.
    if (longPress.state !== 'idle') {
      if (touchHold.current === 'shift' || longPress.state === 'active') return
      longPress.end()
      release()
    }
    // no edit menu while a module mode has the map
    if (engine.moduleMode) return
    // the Control press that turns the map on a Mac fires this event too: that press is a turn, not a menu
    if (engine.turning) return
    openMenu(event.point, event.lngLat, {
      x: event.originalEvent.clientX,
      y: event.originalEvent.clientY,
    })
  }
  /** The hold of a long press: Shift is held, and the drawn node or the dragged vertex is placed again with it */
  const holdShift = () => {
    shiftHeld.current = true
    engine.setModifiers({ ...engine.modifiers, shift: true })
    const at = engine.pointer
    if (drawing && engine.draw.active && at) engine.draw.move(at.point, at.layers)
  }
  // one finger drags a node; two fingers are the map's (pinch, pan)
  const handleTouchStart = (event: MapTouchEvent) => {
    // a new touch is its own gesture: a long press of an earlier one is over, and so is the click it sent
    longPress.cancel()
    afterHold.current = false
    touchHold.current = undefined
    engine.setModifiers(keysOf(event.originalEvent))
    // a second finger is the map's (pinch, pan): a Shift hold of the first finger ends
    if (event.points.length !== 1 || engine.measuring) {
      if (shiftHeld.current) endShiftHold()
      return
    }
    if (engine.moduleMode) {
      modulePointer.current = event.lngLat
      if (engine.moduleModePress(event.point, event.lngLat.lng, event.lngLat.lat))
        event.preventDefault()
      return
    }
    press(event)
    const { point, lngLat } = event
    // the pointer is where the finger is: a drawn node and a dragged vertex are placed there
    setEnginePointer(engine, { point, lon: lngLat.lng, lat: lngLat.lat, layers: interactive })
    const touch = event.originalEvent.touches[0]
    if (!touch) return
    const screen = { x: touch.clientX, y: touch.clientY }
    // What a long press does is decided now, by what is under the finger: Shift while drawing, and on a selected
    // vertex that is dragged (the drag is then constrained). Anywhere else in browse mode it is the edit menu,
    // as iD's touch long press. iOS sends no contextmenu, so this timer is not MapLibre's alone.
    const onSelectedVertex = dragging !== null && selectedIds.includes(dragging)
    touchHold.current = drawing !== undefined || onSelectedVertex ? 'shift' : 'menu'
    longPress.start(screen, () => {
      if (touchHold.current === 'shift') {
        holdShift()
        return
      }
      release()
      openMenu(point, lngLat, screen)
    })
  }
  const handleTouchMove = (event: MapTouchEvent) => {
    const touch = event.originalEvent.touches[0]
    // a finger that moves beyond the tolerance pans or drags: its long press that waits is over (long-press.ts)
    if (event.points.length !== 1) longPress.cancel()
    else if (touch) longPress.move({ x: touch.clientX, y: touch.clientY })
    // a held Shift keeps the map still: the finger moves the node
    if (shiftHeld.current) event.preventDefault()
    if (event.points.length === 1) movePointer(event)
  }
  const handleTouchEnd = () => {
    // the press is over: a long press that had become active is answered here, and its click is not the map's
    const held = longPress.end()
    afterHold.current = held
    if (!shiftHeld.current) {
      release()
      return
    }
    // a Shift hold places the node where the finger lifts, with the constraint, as a tap does (drawClick). Shift is let
    // go only after that, since the constraint reads it when the drawing settles.
    const at = engine.pointer
    if (drawing && at) {
      void drawClick(engine, select, drawing, at.point, at.layers).then(endShiftHold)
      return
    }
    release()
    endShiftHold()
  }
  const handleTouchCancel = () => {
    // a touch the system takes (a gesture of its own) places nothing
    longPress.cancel()
    afterHold.current = false
    if (shiftHeld.current) endShiftHold()
    release()
  }

  /** The double click that ends a drawing must not zoom the map afterwards */
  const guardZoom = () => {
    lastDrawClick = performance.now()
    setZoomGuard(true)
    // one timer: the guard ends 500 ms after the last click, not after the first
    clearTimeout(zoomGuardTimer)
    zoomGuardTimer = setTimeout(() => setZoomGuard(false), 500)
  }
  const handleClick = (event: MapLayerMouseEvent) => {
    // any click on the map closes a read-only feature's bubble, also one that adds a point or draws (a click on a
    // read-only feature opens it again below)
    closeLockedBubble()
    // the click that MapLibre sends after a turn that moved is not a click: the selection stays
    if (performance.now() - engine.turnedAt < 300) return
    // the click that the touch of a long press sent is not the map's: it placed or selected nothing (afterHold)
    if (afterHold.current) {
      afterHold.current = false
      return
    }
    engine.setModifiers(keysOf(event.originalEvent))
    // a click while a module mode is on goes to that mode: it does not select
    if (engine.moduleMode) {
      // the click's place is the pointer's place for a snap, as a move is (engine.pointer.layers)
      const { lng, lat } = event.lngLat
      setEnginePointer(engine, { point: event.point, lon: lng, lat, layers: interactive })
      engine.moduleModeClick(event.point, lng, lat)
      return
    }
    if (engine.measuring) {
      // the first click sets the start of the measure, the second ends it: nothing is selected
      guardZoom()
      engine.measureClick(event.lngLat.lng, event.lngLat.lat)
      return
    }
    if (mode === 'add-point') {
      // on a vertex or a point that is there, the click selects it: no second node at the same place
      // on a line, the new node is a vertex of that way (as iD does); anywhere else a point is added
      const on = engine.snapAt(event.point, interactive, new Set())
      if (on?.type === 'node') {
        // a favourite that started this mode tags the node that is there
        giveFavouriteTagsToNode({ editor, engine }, on.id)
        engine.setMode('browse')
        select(on.id)
        return
      }
      if (on?.type === 'way') {
        const id = engine.addNodeOn(on)
        giveFavouriteTagsToNode({ editor, engine }, id)
        markNewFeature(id)
        engine.setMode('browse')
        select(id)
        return
      }
      // the new point is selected, so the sidebar asks what it is
      // a favourite that started this mode gives the point its tags
      const id = addPointWithFavourite({ engine }, event.lngLat.lng, event.lngLat.lat)
      if (id) markNewFeature(id)
      engine.setMode('browse')
      select(id)
      return
    }
    if (drawing) {
      guardZoom()
      void drawClick(engine, select, drawing, event.point, interactive).then(
        (finished) => finished && guardZoom(),
      )
      return
    }
    if (mode === 'move' || mode === 'rotate') {
      // the click puts the selection down where it is now. A tap is not a place for it: the handles gave the places
      // (RotateHandle.tsx), and a tap on the map only says done.
      if (device().input !== 'touch') engine.transform.move(event.lngLat.lng, event.lngLat.lat)
      engine.setMode('browse')
      return
    }
    // all the features at the place: the first is what a click selects, as `pick` gives it
    const ids = engine.pickAll(event.point, interactive)
    const id = ids[0] ?? null
    const { locked: lockedHere } = engine.pickWithLocked(event.point, interactive)
    // the photo opens, and no feature is selected
    const photo = photoToOpen(event.target, event.point, (id ?? lockedHere) !== null)
    if (photo) {
      openPhotoHit(photo, event.lngLat)
      return
    }
    // a note or a marker of a module takes the click itself (its own handler): no feature is selected
    if (noteAt(event.target, event.point)) return
    // a read-only feature first in the priority (engine.pickWithLocked): its bubble opens, and the selection is
    // cleared as on open ground (LockedBubble.tsx). Shift keeps the selection and opens nothing.
    const locked = event.originalEvent.shiftKey ? null : lockedHere
    if (locked) {
      select(null)
      setStack(null)
      openLockedBubble({ id: locked, lon: event.lngLat.lng, lat: event.lngLat.lat })
      return
    }
    // Shift adds a feature to the selection or takes it out, as in iD. Shift on open ground keeps the
    // selection (iD's behaviour/select.js: targeting nothing changes nothing with Shift); a plain click clears it.
    if (event.originalEvent.shiftKey) {
      if (id)
        select(
          selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id],
        )
      return
    }
    select(id)
    // several features here: the pill and the keys reach the others (stack.ts)
    setStack(ids.length > 1 ? { lon: event.lngLat.lng, lat: event.lngLat.lat, ids } : null)
  }
  const handleDblClick = (event: MapLayerMouseEvent) => {
    if (mode !== 'browse' || engine.measuring || performance.now() - lastDrawClick < 500) {
      event.preventDefault()
      return
    }
    // on the line of a way a double click adds a node there, as in iD; elsewhere it zooms
    const node = engine.insertNode(event.point, interactive)
    if (!node) {
      // the second click of a double click near a node of a way picks that node: no node is added, and the map
      // must not zoom either. Inside an area (no line under the pointer) it zooms.
      const picked = engine.pick(event.point, interactive)
      if (picked?.[0] === 'n' && engine.data.nodeWays.has(picked) && !engine.isReadOnly(picked))
        event.preventDefault()
      return
    }
    event.preventDefault()
    select(node)
    // the pill of the click before listed the features there; the new node is what is selected now
    setStack(null)
  }

  // the map's cursor: a module mode's while it is on, else the pointer's in browse mode, else the crosshair
  let mapCursor = 'crosshair'
  if (moduleMode) mapCursor = moduleMode.cursor ?? 'crosshair'
  else if (mode === 'browse' && !measuring) mapCursor = cursor
  return (
    <Map
      id="mainMap"
      mapLib={maplibregl}
      initialViewState={{
        longitude: initialCamera.lng,
        latitude: initialCamera.lat,
        zoom: initialCamera.zoom - 1,
        bearing: initialCamera.bearing ?? 0,
        // the URL's tilt counts only where a module allows one (MapLibre clamps it to maxPitch)
        pitch: initialCamera.pitch ?? 0,
      }}
      mapStyle={EMPTY_STYLE}
      // OSM zoom 2, the world view: iD and Rapid stop there too (docs/research/zoom-study.md, D4)
      minZoom={1}
      maxZoom={23}
      fadeDuration={config.fade}
      locale={mapLocale}
      attributionControl={false}
      // the turn is by the mouse (startTurnOnOpenMap), by two fingers and by N and Shift+arrows (useShortcuts)
      dragRotate={false}
      // no tilt, from any gesture or key, unless a module allows one (`map.view`); then two fingers tilt too
      maxPitch={maxPitch}
      pitchWithRotate={false}
      touchPitch={maxPitch > 0}
      // the keys are the editor's (useShortcuts): MapLibre's would turn by 15 degrees, and tilt
      keyboard={false}
      cursor={mapCursor}
      // Shift-drag is not MapLibre's box zoom here: Shift-click selects several features
      boxZoom={false}
      doubleClickZoom={mode === 'browse' && !measuring && !zoomGuard}
      onLoad={handleLoad}
      // the pill's place is the place of the click: a pan or a zoom ends the stack
      onMoveStart={() => {
        dropStack()
        closeLockedBubble()
      }}
      onMove={handleMove}
      onMoveEnd={handleMoveEnd}
      onRotate={handleRotate}
      onPitch={handlePitch}
      onResize={handleResize}
      onMouseDown={handleMouseDown}
      onMouseUp={release}
      onMouseMove={handleMouseMove}
      onMouseOut={() => hoverPhotoHit(null)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onContextMenu={handleContextMenu}
      onClick={handleClick}
      onDblClick={handleDblClick}
    >
      <OsmLayers
        options={options}
        sourceOptions={{ tolerance: config.tolerance, maxzoom: config.sourceMaxZoom }}
      />
      <ModuleLayers editor={editor} engine={engine} />
      <SelectionOutline icons={options.icons} />
      {/* with a menu open its marker is the count: the pill is not shown twice */}
      {!menu && <StackPicker />}
      <LockedBubble />
      <FavouriteHint />
      <FollowLocation />
      <MoveHandle onMenu={openHandleMenu} />
      <RotateHandle />
      {measuring && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-800 shadow ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-white/10"
        >
          {m.map_measure_hint({ ...device() })}
        </div>
      )}
      {measuring && engine.map && (blankLoupe || background) && (
        <MeasureLoupe
          map={engine.map}
          source={background?.source}
          brightness={background?.brightness ?? 1}
        />
      )}
      {menu && <MapContextMenu place={menu} onClose={() => setMenu(null)} />}
      <PasteTagsDialog />
      <OperationConfirmDialog />
    </Map>
  )
}

/**
 * The features a link selects (`id=w1`), as iD's `zoomToEntities` does on load: the ones that are not in the data yet
 * are loaded by their id, then selected; without a `map` in the link the map goes to them. So a link with only `#id=`
 * opens at its feature wherever the map was (Tobias, 2026-11-26).
 */
function showStartSelection(engine: MaidEngine, ids: readonly string[], moveTo: boolean) {
  if (ids.length === 0) return
  // with a map in the link the features may well be in its view: first let the view's data come, then load only what
  // is still missing (a relation would else come with all its members, /full)
  if (moveTo) loadAndSelect(engine, ids, true)
  else afterFirstLoad(engine, () => loadAndSelect(engine, ids, false))
}

function loadAndSelect(engine: MaidEngine, ids: readonly string[], moveTo: boolean) {
  const missing = ids.filter((id) => engine.entity(id) === undefined)
  const select = () => {
    // the person may have selected something else meanwhile: only a selection that is still empty or the same
    const now = engine.selection
    if (now.length > 0 && now.join(',') !== ids.join(',')) return
    engine.setSelected(ids)
    if (moveTo) engine.fitTo(ids)
  }
  if (missing.length === 0) {
    select()
    return
  }
  Promise.all(missing.map((id) => engine.loadEntity(id))).then(select, (error: unknown) =>
    notify.failed(error),
  )
}

/** How long the start selection waits at most for the first view's data, and how often it looks */
const FIRST_LOAD_WAIT_MS = 10_000
const FIRST_LOAD_LOOK_MS = 200

/** Calls `done` once the first view's tiles are in (or none are wanted, or after a while): the tile loader's state */
function afterFirstLoad(engine: MaidEngine, done: () => void) {
  const started = Date.now()
  const look = () => {
    const { tiles } = engine
    const loaded = tiles.firstLoadDone && tiles.inflight === 0
    const nothingWanted = tiles.osmZoom() < engine.options.minDataZoom
    if (loaded || nothingWanted || Date.now() - started > FIRST_LOAD_WAIT_MS) done()
    else setTimeout(look, FIRST_LOAD_LOOK_MS)
  }
  setTimeout(look, FIRST_LOAD_LOOK_MS)
}
