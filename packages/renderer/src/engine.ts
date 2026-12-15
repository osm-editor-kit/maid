import {
  createGates,
  createRemoteFetch,
  type Editor,
  type RemoteFetch,
  toMapZoom,
} from '@osm-editor-kit/maid-core'
/**
 * Loads OSM data for the viewport and keeps MapLibre's sources in sync.
 *
 * This is the one place that talks to MapLibre imperatively. The React layer components
 * declare sources and layers; the engine fills them with `updateData`, because re-sending
 * a whole FeatureCollection through React props on every tile would be the slow path we
 * want to avoid (see docs/research/maplibre.md).
 */
import { createFilterSet, type FilterSet } from '@osm-editor-kit/maid-filters'
import { type EditedLevel, levelsOf, onEveryLevel } from '@osm-editor-kit/maid-levels'
import {
  type Action,
  actionAddEntity,
  actionAddMidpoint,
  actionChangeTags,
  actionMoveNode,
  type CombinedTags,
  type Difference,
  Graph,
  OsmWay,
  type OsmJsonElement,
  OsmNode,
} from '@osm-editor-kit/maid-model'
import type { Operation, OperationContext } from '@osm-editor-kit/maid-operations'
import type { Geometry, Preset } from '@osm-editor-kit/maid-presets'
import type { Lens, Tags } from '@osm-editor-kit/maid-style'
import type { Feature } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { dashPatterns, FeatureBuilder, type FeatureBatch, type SourceName } from './build'
import { Camera } from './camera'
import { type ChangeTagsResult, type TagChangeEach, type TagChangeRequest } from './change-tags'
import { queueRemoval, SOURCE_NAMES } from './channels'
import { Clipboard } from './clipboard'
import { applyConstraints, type Neighbour } from './constraint'
import { OsmData } from './data'
import { installDirectionImages } from './direction-images'
import { DragTool } from './drag'
import { DrawTool, nearestOnWay } from './draw'
import { drawnCounts } from './drawn-counts'
import { entityInfo } from './entity-info'
import { featureId } from './feature-id'
import {
  drawnFieldOverlay,
  fieldOverlayFeatures,
  type FieldOverlay,
  type LonLat,
  type Point2,
} from './field-overlay'
import {
  ACTIVE_SOURCE,
  activePinIds,
  EDIT_SOURCES,
  LEVEL_HOVER_STATE,
  LEVEL_NUMBER_STATE,
  LEVEL_STATE,
  type MapDisplay,
  SELECT_SOURCES,
  SOURCES,
  UNLEVELED_STATE,
  withCentres,
} from './layers'
import { MeasureSession } from './measure-session'
import { m } from './messages'
import { type Modifiers, NO_MODIFIERS, sameModifiers } from './modifiers'
import { moduleKeyOf, type ModuleMode, ModuleModeSession, type ScreenPoint } from './module-mode'
import {
  boxesOf,
  centreOfBox,
  extentOfEntity,
  nearbyFeatures,
  type BoxEntry,
  type Nearby,
  type NearbyShape,
  overlaps,
  padBox,
  shapeOf,
} from './nearby'
import { operationContextOf } from './operation-context'
import { operationPreview } from './operation-preview'
import { pickAllFeatures, pickFeature, pickLockedFeature, pickWithLockedFeature } from './pick'
import { PresetsHold } from './presets-hold'
import { movedOf, redrawEntities } from './redraw'
import { relatedIds } from './related'
import { hoverOutline, selectionShape } from './selection-shape'
import { Sender } from './sender'
import type { TagsOfFeature } from './set-tags-each'
import type { Loc, Point } from './snap'
import { TagEdits } from './tag-edits'
import { TileLoader } from './tile-loader'
import { TransformTool } from './transform'
import { conePreviewFeatures, previewBearings } from './viewfield'
import { visibleHeading } from './way-heading'
import { withHulls } from './way-hull'

export type EngineOptions = {
  /** The editor that owns the OSM data and the edit history. The engine reads and changes them there. */
  editor: Editor
  /** OSM API root, e.g. http://localhost:8090/s/medium */
  apiUrl: string
  /** Data loads from this OSM zoom on (iD: 16) */
  minDataZoom: number
  /** Filter states that differ from the editor's filters, as in the URL: `buildings:readonly` */
  filters?: string | null
  /**
   * Called with new features before they go to MapLibre, e.g. to add the images they need.
   * Images that arrive after a tile was laid out do not reliably show up in that tile.
   */
  prepare?: (batch: FeatureBatch) => Promise<void>
  /** Called when the set of dash patterns grew and the layers need to be rebuilt */
  onStyleChange?: () => void
  /**
   * How the engine sends its requests: the editor's `fetch` (gated per service, time-limited, paused on a
   * rate limit). Left out, the engine uses the same rules with gates of its own, for use on its own (tests).
   */
  fetch?: RemoteFetch
  /** What the map shows of the data at the start (`engine.display`). Left out: the normal look. */
  display?: MapDisplay
  /** The building level being edited at the start (`engine.level`). Left out: no level mode. */
  level?: EditedLevel | null
}

/** The engine on its own: the foundation's rules, with gates and a service of its own. */
const standaloneFetch = createRemoteFetch({ gates: createGates(), serviceOf: () => 'local' })

export type EngineMetrics = {
  tiles: number
  /** Relations loaded in full (`loadRelation`) */
  relations: number
  /** Updates sent to MapLibre sources */
  updates: number
  /** Times the live tier was moved into the big sources */
  compactions: number
  bytes: number
  fetchMs: number
  parseMs: number
  mergeMs: number
  buildMs: number
  pushMs: number
  /** Time spent filling in icons after the presets arrived (all slices) */
  fillInMs: number
  features: Record<SourceName, number>
}

/** What the inspector needs to know about one entity */
export type EntityInfo = {
  id: string
  type: 'node' | 'way' | 'relation'
  geometry: Geometry
  tags: Tags
  preset?: Preset
  /** Number of nodes of a way, or members of a relation */
  size?: number
  /** True if a filter lets this entity be looked at but not changed */
  readOnly: boolean
  /** A vertex: the presets of the ways it is on, each way once. The type picker lists what they expect there. */
  parentPresets?: Preset[]
}

/**
 * What a click on the map does. `browse` selects and drags; `add-point` places a new point and
 * returns to `browse`; `draw-line` and `draw-area` add a node per click until the way is finished;
 * in `move` and `rotate` the selection follows the pointer until a click.
 */
/** How far the zoom moves before a shown hull is made again during a zoom (way-hull.ts) */
const HULL_ZOOM_STEP = 0.25

export type Mode = 'browse' | 'add-point' | 'draw-line' | 'draw-area' | 'move' | 'rotate'

export class MaidEngine {
  /** The OSM data: entities and edit history (from the editor), plus the indexes of the builder */
  data: OsmData
  metrics: EngineMetrics = {
    tiles: 0, relations: 0, updates: 0, compactions: 0, bytes: 0, fetchMs: 0, parseMs: 0, mergeMs: 0, buildMs: 0, pushMs: 0, fillInMs: 0,
    features: { areas: 0, lines: 0, points: 0, vertices: 0 },
  } // prettier-ignore

  private builder: FeatureBuilder
  /** The map the engine draws on, once attached */
  map?: MapLibreMap
  /** Map data tiles and relation loads: the requests, their timers and the rate-limit pause (tile-loader.ts) */
  readonly tiles: TileLoader
  /** The update channels to MapLibre, the live tier, compaction and the wait for them (sender.ts) */
  readonly sender: Sender
  private featureSource = new Map<string, SourceName>()
  private dashCount = 0
  private hoverId: string | null = null
  /** Everything that is selected, in the order it was selected. The first is what the inspector shows. */
  private selectedIds: string[] = []
  /** `selectedIds` as a set, for lookups in loops over changes; assigned with it in `setSelected` */
  private selectedSet: ReadonlySet<string> = new Set()
  /** The selection before the current one: a line drawn from a vertex takes the tags of the way selected before it */
  private previousSelectedIds: string[] = []
  private shownHover: string | null = null
  private shownSelected: string[] = []
  /**
   * The copies of the hovered and selected points, by id: what the active source holds (ACTIVE_SOURCE in layers.ts),
   * from which the active pin is drawn. Sent whole on each change: a few features.
   */
  private activeCopies = new Map<string, Feature>()
  /** The ids of the active copies that were sent as selected (flushActive) */
  private activeSelectedKey = ''
  /** Only the selection is drawn, at any zoom. A view option: per visit, not stored. */
  private selectionOnlyShown = false
  /** What the map shows of the data (layers.ts MapDisplay). Per visit: the URL and the person's choice set it (url/display.ts). */
  private displayShown: MapDisplay = 'normal'
  /** The building level being edited (the level mode), or null. Per visit: the URL sets it (url/level.ts). */
  private levelShown: EditedLevel | null = null
  /** While a level is edited: whether the features without a level stay in view (dimmed and locked) */
  private unleveledShown = true
  /** The level whose button the pointer is on: its features stand out (layers.ts LEVEL_DIM) */
  private levelHovered: EditedLevel | null = null
  /** True while `assignLevel` writes: the level lock does not hold for that one change */
  private levelLockPaused = false
  /** The levels of each entity's own tags, asked for by `isOffLevel`, until its entity object changes */
  private levelCache = new WeakMap<object, readonly number[]>()

  // The data comes from the editor, so the engine and the editor's modules see the same entities.
  // Assigned here, not in field initializers, because the builder needs `data`.
  constructor(public options: EngineOptions) {
    this.data = new OsmData(options.editor.context, options.editor.history)
    this.displayShown = options.display ?? 'normal'
    this.levelShown = options.level ?? null
    // after OsmData's own listener, so the lookups are right when the redraw reads them
    options.editor.history.on('stagingchange', (difference) => this.onStagingChange(difference))
    this.builder = new FeatureBuilder(this.data, options.editor.presets)
    this.presetsHold = new PresetsHold({
      editor: options.editor,
      data: this.data,
      builder: this.builder,
      metrics: this.metrics,
      featureSource: this.featureSource,
      isLive: (source, id) => this.sender.live[source].has(id),
      push: (batch, tier) => this.push(batch, tier),
      wake: () => this.sender.wake(),
      changed: () => this.changed(),
    })
    this.filterSet = createFilterSet(options.editor.filters, options.filters)
    this.builder.filters = this.filterSet
    this.tiles = new TileLoader(
      {
        apiUrl: options.apiUrl,
        minDataZoom: options.minDataZoom,
        metrics: this.metrics,
        map: () => this.map,
        merge: (elements) => this.merge(elements),
        flushAll: () => this.sender.flushAll(),
        wake: () => this.sender.wake(),
        touch: () => this.sender.touch(),
      },
      options.fetch ?? standaloneFetch,
    )
    this.camera = new Camera({
      map: () => this.map,
      data: this.data,
      membersOf: this.membersOf,
      minDataMapZoom: toMapZoom(options.minDataZoom),
    })
    this.sender = new Sender({
      editor: options.editor,
      metrics: this.metrics,
      tiles: this.tiles,
      map: () => this.map,
      dragBusy: () => this.dragging.busy,
      presetsPending: () => this.presetsHold.pending,
      debugState: () => this.debugState(),
    })
  }

  // --- Reading state from the UI ---

  private listeners = new Set<() => void>()
  /** Counts up whenever data was merged. For `useSyncExternalStore`. */
  version = 0

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  getVersion = () => this.version

  private hoverListeners = new Set<() => void>()

  /**
   * Hover changes alone, without `changed()`: a hover must not make every reader of the engine render again. The
   * relation overview uses it to light the row of the member under the pointer (`useSyncExternalStore` with
   * `hoverTarget`).
   */
  subscribeHover = (listener: () => void) => {
    this.hoverListeners.add(listener)
    return () => this.hoverListeners.delete(listener)
  }
  /** The id that is hovered, as asked for (a row or the pointer on the map); null when nothing is */
  hoverTarget = () => this.hoverId

  private drawnListeners = new Set<(ids: readonly string[]) => void>()

  /**
   * A module that drew a new way (a rectangle, the parts of a division) hands it over here, after its undo step: the
   * shell selects it and asks for its type, as after the drawing tool (ADR 0011).
   */
  announceDrawn(ids: string | readonly string[]) {
    const list = typeof ids === 'string' ? [ids] : ids
    for (const listener of this.drawnListeners) listener(list)
  }

  /** The shell's side of `announceDrawn`: called with the new ways. Returns the unsubscribe. */
  onDrawn(listener: (ids: readonly string[]) => void) {
    this.drawnListeners.add(listener)
    return () => {
      this.drawnListeners.delete(listener)
    }
  }

  /** Tells the components that read the engine (`subscribe`) to read again. Public for the tools that edit (drag.ts). */
  changed() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  /** Points and vertices held for the presets, and the fill-in once they arrive (presets-hold.ts) */
  private presetsHold!: PresetsHold

  /** The tags an entity had when it was loaded, before any edit; undefined for one that was added here */
  baseTags(id: string) {
    return this.data.history.staging.graph.base.entities.get(id)?.tags
  }

  /**
   * The centre of a feature's extent (iD's extent.center()): a node's location, the middle of a way's or a relation's
   * box. Where the presets and fields with a location set are looked up. Undefined for an unknown id.
   */
  centreOf(id: string): LonLat | undefined {
    const graph = this.data.history.staging.graph
    const entity = graph.hasEntity(id)
    const box = entity && extentOfEntity(graph, entity)
    return box && centreOfBox(box)
  }

  private nearbyMemo?: { graph: Graph; id: string; metres: number; value: Nearby[] }
  private nearbyBoxes?: { graph: Graph; entries: BoxEntry[] }

  /**
   * The features near one feature, for the address field's suggestions (nearby.ts): the features within `metres` of
   * its extent, and whether an area encloses it. Asked only when an address field is shown; kept until the graph
   * changes, so a second ask for the same feature costs nothing.
   */
  nearby(id: string, metres = 200): Nearby[] {
    const graph = this.data.history.staging.graph
    const memo = this.nearbyMemo
    if (memo && memo.graph === graph && memo.id === id && memo.metres === metres) return memo.value
    let value: Nearby[] = []
    const entity = graph.hasEntity(id)
    const selected = entity && shapeOf(graph, id, entity)
    if (entity && selected) {
      if (this.nearbyBoxes?.graph !== graph) this.nearbyBoxes = { graph, entries: boxesOf(graph) }
      // the feature's own nodes are part of it, not its neighbours
      const excluded = new Set<string>([id])
      if (entity instanceof OsmWay) for (const node of entity.nodes) excluded.add(node)
      const near = padBox(selected.box, metres)
      const candidates: NearbyShape[] = []
      for (const { id: other, box } of this.nearbyBoxes.entries) {
        if (excluded.has(other) || !overlaps(box, near)) continue
        const found = graph.hasEntity(other)
        const shape = found && shapeOf(graph, other, found)
        if (shape) candidates.push(shape)
      }
      value = nearbyFeatures(selected, candidates, metres)
    }
    this.nearbyMemo = { graph, id, metres, value }
    return value
  }

  entity(id: string | null): EntityInfo | undefined {
    return entityInfo(this, id)
  }

  /** The node or way with this id in the current graph. Relations and unknown ids give undefined. */
  attach(map: MapLibreMap) {
    this.map = map
    this.applyLevel()
    // a frame drawn after the last data change: `settled()` needs one (see `dataSeq`)
    map.on('render', () => {
      this.sender.renderedSeq = this.sender.dataSeq
    })
    // a hull keeps its size on the ground while the zoom changes, the gap ring its size on the screen: during a zoom
    // the hull is made again every quarter level, so that it does not drift away from the way until the zoom ends
    map.on('zoom', () => {
      if (!this.hullShown || this.outlineZoom === undefined) return
      if (Math.abs(map.getZoom() - this.outlineZoom) >= HULL_ZOOM_STEP) this.pushHighlight()
    })
    this.flushActive()
    // before the first tile is pushed: an image that arrives later does not show in that tile
    installDirectionImages(map)
    this.tiles.loadVisibleTiles()
  }

  /**
   * The map came to rest: what depends on the view is made again (the side line of a field, whose visible part may
   * bend or leave the screen). The shell's map view calls it on each move end.
   */
  refreshForView() {
    this.refreshFieldOverlay()
    // a sharply bent way's hull is made for one zoom: after a zoom it is made again
    const zoom = this.map?.getZoom()
    const outlined = this.outlineFeatures.length > 0 || this.hoverFeatures.length > 0
    if (outlined && zoom !== undefined && zoom !== this.outlineZoom) this.pushHighlight()
  }

  osmZoom() {
    return this.tiles.osmZoom()
  }
  loadVisibleTiles() {
    this.tiles.loadVisibleTiles()
  }
  loadRelation(id: string) {
    return this.tiles.loadRelation(id)
  }
  loadEntity(id: string) {
    return this.tiles.loadEntity(id)
  }
  /** Every version of an element from the API, oldest first, not merged (TileLoader.elementHistory) */
  elementHistory(id: string) {
    return this.tiles.elementHistory(id)
  }

  /** Merges elements of the API into the data and the map. Returns how many entities were new. */
  merge(elements: OsmJsonElement[]) {
    const t0 = performance.now()
    const added = this.data.merge(elements)
    const t1 = performance.now()
    const built = this.builder.build(added)
    // outlines that a complete multipolygon replaced leave the map before the new features go out (build.ts)
    this.removeFeatures(this.builder.takeRemoved())
    const t2 = performance.now()
    // decided now, not when the images are ready: by then the first view may count as complete
    const tier = this.tiles.firstLoadDone ? 'live' : 'base'
    const batch = this.presetsHold.hold(built, tier)
    if (this.options.prepare) {
      // Areas and lines need no image, so they go to MapLibre at once and the worker tiles them while the shell
      // makes the pins and icons. Points and vertices wait for their images.
      this.push({ areas: batch.areas, lines: batch.lines, points: [], vertices: [] }, tier)
      const waiting: FeatureBatch = {
        areas: [],
        lines: [],
        points: batch.points,
        vertices: batch.vertices,
      }
      this.sender.preparing++
      void this.options.prepare(batch).finally(() => {
        this.sender.preparing--
        this.push(waiting, tier)
      })
    } else this.push(batch, tier)
    const t3 = performance.now()
    this.changed()
    this.metrics.mergeMs += t1 - t0
    this.metrics.buildMs += t2 - t1
    this.metrics.pushMs += t3 - t2
    if (dashPatterns.size !== this.dashCount) {
      this.dashCount = dashPatterns.size
      this.options.onStyleChange?.()
    }
    return added.nodes.length + added.ways.length + added.relations.length
  }

  /** Sends features to MapLibre: to the live tier once the first view is complete, else to the big sources */
  private push(
    batch: FeatureBatch,
    tier: 'base' | 'live' = this.tiles.firstLoadDone ? 'live' : 'base',
  ) {
    for (const name of SOURCE_NAMES) {
      const features = batch[name]
      if (features.length === 0) continue
      this.metrics.features[name] += features.length
      let relatedArrived = false
      let focusArrived = false
      for (const f of features) {
        const id = featureId(f)
        if (id === undefined) continue
        this.featureSource.set(id, name)
        if (tier === 'live') this.sender.live[name].set(id, f)
        // a related feature that was not loaded when it was asked for gets its state now
        if (this.wantedRelated.has(id)) {
          this.appliedRelated.delete(id)
          relatedArrived = true
        }
        if (this.wantedFocus.has(id)) {
          this.appliedFocus.delete(id)
          focusArrived = true
        }
      }
      if (relatedArrived) queueMicrotask(() => this.syncRelated())
      if (focusArrived) queueMicrotask(() => this.syncFocus())
      // a selection made before its feature was loaded (from the URL) is shown once it arrives
      if (
        this.selectedIds.length !== this.shownSelected.length &&
        features.some((f) => {
          const id = featureId(f)
          return id !== undefined && this.selectedSet.has(id)
        })
      ) {
        queueMicrotask(() => this.applyHighlight([], 'selected'))
      }
      const channel = this.sender.channels[tier][name]
      channel.queue = channel.queue.concat(features)
      channel.dirty = true
      this.sender.scheduleFlush(channel)
    }
    this.pushSelect(batch)
    this.pushActive(batch)
    this.sender.touch()
  }

  /**
   * Sends a copy of each selected feature in the batch to the selection source (SELECT_SOURCES), whatever tier it
   * goes to: the layers draw it below the floor of the data (layers.ts). Called for every batch, so a selected
   * feature that loads or changes later is current there too.
   */
  private pushSelect(batch: FeatureBatch) {
    if (this.selectedIds.length === 0) return
    const selected = new Set(this.selectedIds)
    for (const name of SOURCE_NAMES) {
      const picked = batch[name].filter((f) => {
        const id = featureId(f)
        return id !== undefined && selected.has(id)
      })
      if (picked.length === 0) continue
      const channel = this.sender.channels.select[name]
      channel.queue = channel.queue.concat(picked)
      channel.dirty = true
      this.sender.scheduleFlush(channel)
    }
  }

  /**
   * A batch that arrives or changes (a load, an edit, a drag step): a wanted point in it replaces the copy held, so the
   * active pin follows the data. A wanted point that is not loaded yet gets its copy here when it arrives.
   */
  private pushActive(batch: FeatureBatch) {
    const wanted = new Set(activePinIds(this.hoverId, this.selectedIds))
    if (wanted.size === 0) return
    let changed = false
    for (const f of batch.points) {
      const id = featureId(f)
      if (id !== undefined && wanted.has(id)) {
        this.activeCopies.set(id, f)
        changed = true
      }
    }
    if (changed) this.flushActive()
  }

  /**
   * Brings the copies in line with the hovered and selected points: the copies of ids no longer wanted go, and each
   * wanted standalone point gets a copy (a node in a way is a vertex, which has no pin here). Called when the hover or
   * the selection changes, so a hover shows its pin when the source has it (a few features: cheap).
   */
  private syncActive() {
    const wanted = activePinIds(this.hoverId, this.selectedIds)
    let changed = false
    // deleting the entry being visited is safe for a Map
    for (const id of this.activeCopies.keys()) {
      if (wanted.includes(id)) continue
      this.activeCopies.delete(id)
      changed = true
    }
    for (const id of wanted) {
      // a point not loaded yet gets its copy when its batch arrives (pushActive)
      if (this.activeCopies.has(id) || !this.featureSource.has(id) || this.data.nodeWays.has(id))
        continue
      const point = this.redraw([{ id, moved: false }]).batch.points.find(
        (f) => featureId(f) === id,
      )
      if (point) {
        this.activeCopies.set(id, point)
        changed = true
      }
    }
    // a hovered point that is clicked keeps its copy, but its shadow changes from the hover's to the selection's
    const selectedKey = [...this.activeCopies.keys()]
      .filter((id) => this.selectedSet.has(id))
      .join()
    if (changed || selectedKey !== this.activeSelectedKey) this.flushActive()
  }

  /**
   * Sends the copies to the active source: the whole set, which is a few features. Each says whether it is selected
   * (`sel`), for the shadow behind its pin: the source has no feature state (see ACTIVE_SOURCE).
   */
  private flushActive() {
    const source = this.map?.getSource<GeoJSONSource>(ACTIVE_SOURCE)
    if (!source) return
    const features: Feature[] = []
    const selected: string[] = []
    for (const [id, f] of this.activeCopies) {
      const sel = this.selectedSet.has(id)
      if (sel) selected.push(id)
      features.push({ ...f, properties: { ...f.properties, sel } })
    }
    this.activeSelectedKey = selected.join()
    this.sender.dataSeq++
    this.sender.activeSending++
    void source.setData({ type: 'FeatureCollection', features }).finally(() => {
      this.sender.activeSending--
      this.sender.dataSeq++
      this.sender.wake()
    })
  }

  /**
   * The selection's copies follow the selection: a feature that was deselected leaves the selection source, and
   * a feature that was selected now is built and sent there (a feature not loaded yet comes with its batch).
   */
  private syncSelectTier(previous: readonly string[], selected: readonly string[]) {
    const kept = new Set(selected)
    const before = new Set(previous)
    for (const id of previous) if (!kept.has(id)) this.dropFromSelectTier(id)
    const added = selected.filter((id) => !before.has(id) && this.featureSource.has(id))
    if (added.length === 0) return
    // the same features the data would be built as, for these ids only; pushSelect keeps the selected ones
    this.pushSelect(this.redraw(added.map((id) => ({ id, moved: false }))).batch)
  }

  private dropFromSelectTier(id: string) {
    const name = this.featureSource.get(id)
    if (!name) return
    const channel = this.sender.channels.select[name]
    queueRemoval(channel, id)
    this.sender.scheduleFlush(channel)
  }

  /**
   * Only the selection is drawn, at any zoom, and the data is hidden (layers.ts `selectionOnly`). Per visit. No control
   * sets it since its top bar button went (Tobias, 2026-11-12); kept for a module or a check that needs it.
   */
  get selectionOnly() {
    return this.selectionOnlyShown
  }

  /**
   * Whether the selection's copies (the `--select` twins) have anything to draw: something is selected, or the data is
   * hidden. Read by MapView into `buildLayers` (layers.ts `selectTwins`); a change of the selection or of selectionOnly
   * calls `changed()`, so the layers follow.
   */
  get selectTwins() {
    return this.selectionOnlyShown || this.selectedIds.length > 0
  }

  setSelectionOnly(on: boolean) {
    if (on === this.selectionOnlyShown) return
    this.selectionOnlyShown = on
    this.changed()
  }

  /**
   * What the map shows of the data: the look, the wireframe or the edits in colour (layers.ts). Read by MapView into
   * `buildLayers`, so the layers follow with no feature built again. The built features carry what an edit changed
   * (the builder's `ed`), so the edits highlight needs no rebuild.
   */
  get display(): MapDisplay {
    return this.displayShown
  }

  /** Shows the data as `display`. A change tells the components that read the engine (`subscribe`). */
  setDisplay(display: MapDisplay) {
    if (display === this.displayShown) return
    this.displayShown = display
    this.changed()
  }

  /**
   * The building level being edited, or null. While a level is chosen, features on the levels next to it are dimmed,
   * features further away are hidden (the layers read the map's global state, layers.ts LEVEL_DIM), and none of them
   * can be picked or changed (`isOffLevel`).
   * Features with no level stay as they are.
   */
  get level(): EditedLevel | null {
    return this.levelShown
  }

  /** Edits on `level`, or on the features without a level (`'none'`); null ends the level mode */
  setLevel(level: EditedLevel | null) {
    if (level === this.levelShown) return
    this.levelShown = level
    this.levelHovered = null
    this.applyLevel()
    this.changed()
  }

  /** While a level is edited: whether the features without a level stay in view, dimmed and locked */
  get unleveledVisible() {
    return this.unleveledShown
  }

  setUnleveledVisible(shown: boolean) {
    if (shown === this.unleveledShown) return
    this.unleveledShown = shown
    this.applyLevel()
    this.changed()
  }

  /** Makes the features of this level stand out while the pointer is on its button; null ends it */
  hoverLevel(level: EditedLevel | null) {
    if (level === this.levelHovered) return
    this.levelHovered = level
    this.applyLevel()
  }

  /**
   * The level mode as the map's global state (layers.ts LEVEL_DIM): the edited level as text, as the features carry
   * their levels (`lv`, build.ts), and as a number for the levels next to it (`lo`, `hi`); whether the features
   * without a level show; the hovered level
   */
  private applyLevel() {
    const map = this.map
    if (!map) return
    const level = this.levelShown
    map.setGlobalStateProperty(LEVEL_STATE, level === null ? null : String(level))
    map.setGlobalStateProperty(LEVEL_NUMBER_STATE, typeof level === 'number' ? level : null)
    map.setGlobalStateProperty(UNLEVELED_STATE, this.unleveledShown)
    map.setGlobalStateProperty(
      LEVEL_HOVER_STATE,
      this.levelHovered === null ? null : String(this.levelHovered),
    )
  }

  /** The tags a new feature starts with: the level being edited, as MapComplete gives a new point its floor */
  levelTags(): Tags {
    return typeof this.levelShown === 'number' ? { level: String(this.levelShown) } : {}
  }

  /**
   * True while a level is edited and this entity is not on it: it cannot be picked or changed. On a level, the
   * features on other levels and the features without a level are off; while the features without a level are
   * edited (`'none'`), every feature with a level is off. A node without a level of its own is on the levels of its
   * ways (a corner of a room).
   */
  /**
   * True if a click or a hover passes this feature by: it is on another level (isOffLevel), or a filter makes it
   * read-only (build.ts isLocked). Such a feature is drawn faint and is context only; a search or a link can still
   * select it, and the inspector then says why it cannot be changed.
   */
  isUnpickable(id: string) {
    return this.isOffLevel(id) || this.builder.isLocked(id)
  }

  isOffLevel(id: string) {
    const level = this.levelShown
    if (level === null || this.levelLockPaused) return false
    const levels = this.levelsOfEntity(id)
    if (level === 'none') return levels.length > 0
    if (levels.includes(level)) return false
    // a building outline without a level stands on every level, and so do its corners (levels onEveryLevel)
    return !(levels.length === 0 && this.isOnEveryLevel(id))
  }

  /** A building outline without a level, or a node without a level whose ways are all such outlines */
  private isOnEveryLevel(id: string): boolean {
    if (id[0] === 'n') {
      const ways = this.data.nodeWays.get(id) ?? []
      return ways.length > 0 && ways.every((way) => this.isOnEveryLevel(way))
    }
    const entity = id[0] === 'w' ? this.data.way(id) : this.data.relation(id)
    return entity !== undefined && onEveryLevel(entity.tags)
  }

  /**
   * Gives a feature its level (and stairs their `incline`), as one undo step: the "Set level" menu on a locked
   * feature without a level, the inspector's level section. Only the
   * level lock is passed over for it, as that is what it lifts; a filter that protects the feature still refuses.
   */
  assignLevel(id: string, value: string, incline?: 'up' | 'down') {
    this.levelLockPaused = true
    try {
      // a pair of levels on stairs comes with the direction they climb in (`incline`, along the way)
      const set: Record<string, string> = incline ? { level: value, incline } : { level: value }
      return this.changeTags([id], { set }, `Set level=${value}`)
    } finally {
      this.levelLockPaused = false
    }
  }

  /** The levels of an entity (empty: it has none), for the level picker's counts */
  levelsOf(id: string): readonly number[] {
    return this.levelsOfEntity(id)
  }

  private levelsOfEntity(id: string): readonly number[] {
    const entity =
      id[0] === 'n'
        ? this.data.node(id)
        : id[0] === 'w'
          ? this.data.way(id)
          : this.data.relation(id)
    if (!entity) return []
    let own = this.levelCache.get(entity)
    if (!own) {
      own = levelsOf(entity.tags).levels
      this.levelCache.set(entity, own)
    }
    if (own.length > 0 || entity.type !== 'node') return own
    // a node without a level of its own is on its ways' levels, asked each time: a way's level can change while the
    // node object stays the same, so a cached union would go stale
    const ways = this.data.nodeWays.get(id) ?? []
    if (ways.length === 0) return own
    const of = new Set<number>()
    for (const way of ways) for (const l of this.levelsOfEntity(way)) of.add(l)
    return of.size === 0 ? own : [...of].sort((a, b) => a - b)
  }

  /**
   * Starts the data again after an upload. The caller has reset the editor's history, so the data is
   * empty: the features come off the map, the loads in flight are cancelled, and the selection is the
   * one the server gave (`selection`). The visible tiles load again after `delayMs`, as iD and Rapid
   * wait for the server's replication. A pan within that wait loads the view at once.
   */
  reloadAfterUpload(selection: readonly string[], delayMs: number) {
    // OsmData updates these indexes only for what changes; after a reset they would still name the old data
    this.data.nodeUses.clear()
    this.data.nodeWays.clear()
    this.data.endpoints.clear()
    this.data.wayMultipolygons.clear()
    this.data.wayRelations.clear()
    this.tiles.restart()
    this.rebuildAll()
    this.setSelected(selection)
    this.tiles.scheduleWake(Date.now() + delayMs)
    this.changed()
  }

  /**
   * Resolves when all requested tiles are merged and MapLibre has drawn them (see `Sender.settled`).
   */
  settled(timeoutMs = 60000) {
    return this.sender.settled(timeoutMs)
  }

  /**
   * What the engine is waiting for, in plain values: the counters `settled()` looks at and the state of each channel.
   * The benchmark writes it when a wait times out. Changes nothing.
   */
  debugState() {
    const channels: Record<
      string,
      { busy: boolean; dirty: boolean; queued: number; removals: number }
    > = {}
    for (const [tier, group] of Object.entries(this.sender.channels)) {
      for (const [name, channel] of Object.entries(group)) {
        channels[`${tier}/${name}`] = {
          busy: channel.busy,
          dirty: channel.dirty,
          queued: channel.queue.length,
          removals: channel.removals.length,
        }
      }
    }
    const tiles: Record<string, number> = {}
    for (const state of this.tiles.loads.tiles.values()) {
      tiles[state.status] = (tiles[state.status] ?? 0) + 1
    }
    return {
      inflight: this.tiles.inflight,
      pushing: this.sender.pushing(),
      parts: {
        preparing: this.sender.preparing,
        presetsPending: this.options.editor.presetsPending,
        fillingIn: this.presetsHold.fillingIn,
        held: this.presetsHold.heldCount,
        flushTimer: this.sender.flushTimer !== undefined,
        activeSending: this.sender.activeSending,
        dataSeq: this.sender.dataSeq,
        renderedSeq: this.sender.renderedSeq,
        dragBusy: this.dragging.busy,
        compacting: this.sender.compacting,
      },
      channels,
      tiles,
      pausedUntil: this.tiles.loads.pausedUntil,
      waiters: this.sender.waiters.length,
      firstLoadDone: this.tiles.firstLoadDone,
      selection: [...this.selectedIds],
      shown: { selected: [...this.shownSelected], hovered: this.shownHover },
      metrics: { ...this.metrics },
    }
  }

  // --- Data changes ---

  /**
   * Moves a node, as dragging a vertex would, and resolves with the time until the change is
   * on screen. A move on its own is one undo step; a drag is one step when it ends (`endDrag`).
   */
  async moveNode(id: string, lon: number, lat: number) {
    const ms = await this.moveNodeStep(id, lon, lat)
    this.data.history.commit({ annotation: m.undo_moved_node(), selectedIDs: [id] })
    return ms
  }

  /**
   * Performs one move on the work in progress and sends the features that use the node to
   * MapLibre. A drag calls this for every step; only `moveNode` and `endDrag` make an undo step. Public for the edit benchmark.
   */
  async moveNodeStep(id: string, lon: number, lat: number) {
    const { map } = this
    if (!map || !this.data.node(id)) throw new Error(`Cannot move node ${id}`)
    const t0 = performance.now()
    // not announced to React: this runs on every pointer move, the commit at the end is announced
    this.change(() => this.data.history.perform(actionMoveNode(id, [lon, lat])), false)
    await Promise.all(
      Object.values(this.sender.channels.live).map((channel) => this.sender.channelIdle(channel)),
    )
    await new Promise<void>((resolve) => {
      map.triggerRepaint()
      void map.once('render').then(() => resolve())
    })
    return performance.now() - t0
  }

  /**
   * A feature that is about to get a newer copy in the live tier: hide its original in the big
   * source through feature state, which costs no re-tiling. Compaction shows it again.
   */
  private hideOriginals(batch: FeatureBatch) {
    for (const name of SOURCE_NAMES) {
      for (const f of batch[name]) {
        const id = featureId(f)
        if (id === undefined || this.sender.editing.has(id) || this.sender.live[name].has(id))
          continue
        this.sender.editing.add(id)
        for (const source of withCentres(SOURCES[name]))
          this.map?.setFeatureState({ source, id }, { editing: true })
      }
    }
  }

  // --- Changing tags (tag-edits.ts) ---

  readonly tagEdits = new TagEdits(this)
  setTag(id: string, key: string, value: string | undefined) {
    this.tagEdits.setTag(id, key, value)
  }
  changeTags(
    ids: readonly string[],
    change: TagChangeRequest,
    annotation: string = m.undo_changed_tags(),
  ): ChangeTagsResult {
    return this.tagEdits.changeTags(ids, change, annotation)
  }
  changeTagsEach(
    changes: readonly TagChangeEach[],
    annotation: string = m.undo_changed_tags(),
  ): ChangeTagsResult {
    return this.tagEdits.changeTagsEach(changes, annotation)
  }
  setTagsEach(
    changes: readonly TagsOfFeature[],
    annotation: string = m.undo_changed_tags(),
  ): ChangeTagsResult {
    return this.tagEdits.setTagsEach(changes, annotation)
  }
  combinedTagsOf(ids: readonly string[]): CombinedTags {
    return this.tagEdits.combinedTagsOf(ids)
  }

  /** Replaces all tags of an entity, for example when a preset is chosen. One undo step. */
  setTags(id: string, tags: Tags, annotation: string = m.undo_changed_tags()) {
    if (!this.data.history.staging.graph.hasEntity(id) || this.isReadOnly(id)) return
    this.edit(actionChangeTags(id, tags), annotation, [id])
  }

  // --- Filters ---

  private filterSet: FilterSet

  /** The editor's filters with their current states */
  get filters() {
    return this.filterSet
  }

  /**
   * Changes the states of the filters. Every feature is built again, because a filter decides
   * whether an object has a feature at all; nothing is loaded again.
   */
  setFilters(filters: FilterSet) {
    if (filters === this.filterSet) return
    this.filterSet = filters
    this.builder.filters = filters
    this.rebuildAll()
    // what is selected may be hidden or read-only now
    this.setSelected(this.selectedIds.filter((id) => this.featureSource.has(id)))
    this.changed()
  }

  /** The tags of a way's relations, to ask the filters about it as the map does (FilterSet `parents`) */
  filterParents(id: string) {
    return this.builder.parentTags(id)
  }

  /**
   * True for a feature a filter makes read-only on the level being edited: it is drawn dashed (build.ts lockLine), and
   * a click on it opens its bubble instead of selecting it (pickLocked).
   */
  isLockedFeature(id: string) {
    return this.builder.isLocked(id) && !this.isOffLevel(id)
  }

  /** The read-only feature at this pixel, for a click or hover that hit nothing editable */
  pickLocked(point: { x: number; y: number }, layerIds: string[], tolerance = 6) {
    return pickLockedFeature(this, point, layerIds, tolerance)
  }

  /**
   * What a pointer at this pixel lands on, the read-only features included: the editable feature `pick` gives, or a
   * read-only one when it comes first in iD's priority (vertex, point, line, area). A read-only road over an editable
   * landuse area is the road, so its bubble opens and the area is not selected under it.
   */
  pickWithLocked(point: { x: number; y: number }, layerIds: string[], tolerance = 6) {
    return pickWithLockedFeature(this, point, layerIds, tolerance)
  }

  /** The read-only features opened for editing once (unlockOnce) */
  get unlocked(): ReadonlySet<string> {
    return this.builder.unlocked
  }

  /**
   * Opens one read-only feature for editing, once: it is drawn and edited as any other (tags, moving, its nodes) until
   * it leaves the selection, and then it is read-only again (relockUnselected). Tobias 2026-12-01: "nur einmal edit
   * aktivieren, und wenn ich weg klicke ist wieder readonly".
   */
  unlockOnce(id: string) {
    if (!this.builder.isReadOnly(id) || this.builder.unlocked.has(id)) return
    this.builder.unlocked.add(id)
    this.redrawLock([id])
    this.changed()
  }

  /**
   * Locks again what unlockOnce opened and the selection no longer holds: neither the feature itself nor one of its
   * nodes (a vertex of an opened way is selected to drag it).
   */
  private relockUnselected() {
    const { unlocked } = this.builder
    if (unlocked.size === 0) return
    const relocked: string[] = []
    for (const id of unlocked) {
      const nodes = id[0] === 'w' ? (this.data.way(id)?.nodes ?? []) : []
      const kept = this.selectedSet.has(id) || nodes.some((n) => this.selectedSet.has(n))
      if (kept) continue
      unlocked.delete(id)
      relocked.push(id)
    }
    if (relocked.length > 0) this.redrawLock(relocked)
  }

  /**
   * Draws features whose lock changed (unlockOnce, relockUnselected) again, with the nodes of a way: its vertices are
   * open or locked with it (build.ts isVertexFiltered). Only these, not the whole map: a lock is decided per feature, a
   * filter change (setFilters) still builds everything.
   */
  private redrawLock(ids: readonly string[]) {
    const entities: { id: string; moved: boolean }[] = []
    for (const id of ids) {
      entities.push({ id, moved: false })
      if (id[0] === 'w')
        for (const node of this.data.way(id)?.nodes ?? []) entities.push({ id: node, moved: false })
    }
    const { batch, remove } = this.redraw(entities)
    this.removeFeatures(remove)
    this.sendBatch(batch)
  }

  private lensState: Lens | null = null

  /** The lens the map is styled with, or null for the default look */
  get lens() {
    return this.lensState
  }

  /**
   * Restyles the map with a lens (lenses are data: see @osm-editor-kit/maid-style lens.ts), or
   * back to the default look with null. Every feature is built again, as for filters; nothing is
   * loaded again and the data does not change.
   */
  setLens(lens: Lens | null) {
    if (lens === this.lensState) return
    this.lensState = lens
    this.builder.lens = lens ?? undefined
    this.rebuildAll()
    this.setSelected(this.selectedIds.filter((id) => this.featureSource.has(id)))
    this.changed()
  }

  /** True if the filters let this entity be looked at but not changed */
  isReadOnly(id: string) {
    return this.builder.isReadOnly(id) || this.isOffLevel(id)
  }

  /** How many objects each filter hides, by filter id */
  hiddenCounts() {
    return this.builder.hidden
  }

  /** Takes every feature off the map and builds all of them again from the data */
  private rebuildAll() {
    const { map } = this
    if (this.draw.active) this.draw.cancel()
    for (const name of SOURCE_NAMES) {
      const ids = [...this.featureSource].filter(([, source]) => source === name).map(([id]) => id)
      for (const tier of ['base', 'live', 'select'] as const) {
        const channel = this.sender.channels[tier][name]
        // features that were still waiting to be sent are dropped with the rest
        channel.queue = []
        channel.removals = channel.removals.concat(ids)
        channel.dirty = true
      }
      this.sender.live[name].clear()
      // only where the state was set: MapLibre throws on its next frame when a key is removed
      // from a feature that has no state in that source
      for (const id of this.sender.editing) {
        for (const source of withCentres(SOURCES[name])) {
          const target = { source, id }
          if (map?.getFeatureState(target).editing !== undefined)
            map.removeFeatureState(target, 'editing')
        }
      }
    }
    this.sender.editing.clear()
    this.featureSource.clear()
    this.builder.reset()
    // the copies are rebuilt from the data that comes back; a wanted point that is gone leaves no copy
    this.activeCopies.clear()
    const rebuilt = this.builder.build(this.data.all())
    this.removeFeatures(this.builder.takeRemoved())
    this.push(rebuilt, 'base')
    this.flushActive()
    for (const channel of this.sender.allChannels()) void this.sender.flush(channel)
    queueMicrotask(() => this.applyHighlight([], 'selected'))
  }

  // --- Operations ---

  /**
   * What an operation looks at: the current data and the selection. `at`: where the edit menu was opened with the
   * pointer, as [lon, lat] (`OperationContext.at`). `choice`: the target picked in the edit menu's flyout
   * (`OperationContext.choice`).
   */
  operationContext(
    at?: [number, number],
    choice?: string,
    picks?: Readonly<Record<string, string>>,
  ): OperationContext {
    // the presets let extract refuse a feature whose point would carry no tags (a building), as iD
    const presets = this.options.editor.presets
    const presetOf: OperationContext['presetOf'] =
      presets &&
      ((entity, graph) =>
        presets.match(entity.tags, entity.geometry(graph), this.centreOf(entity.id)))
    const context = operationContextOf(this.map, this.data, this.selectedIds, presetOf)
    return at || choice !== undefined || picks
      ? {
          ...context,
          ...(at && { at }),
          ...(choice !== undefined && { choice }),
          ...(picks && { picks }),
        }
      : context
  }

  /**
   * The operation that waits for the mapper's OK (`Operation.confirm`), with where and how it was asked; null when none
   * does. The shell's confirm dialog reads it, and `confirmOperation` or `cancelOperation` ends it.
   */
  pendingOperation: {
    operation: Operation
    at?: [number, number]
    choice?: string
  } | null = null

  /** Runs the waiting operation with the picked values, as one undo step; returns what `runOperation` returns */
  confirmOperation(picks: Readonly<Record<string, string>>) {
    const pending = this.pendingOperation
    if (!pending) return undefined
    this.pendingOperation = null
    const next = this.runOperation(pending.operation, pending.at, pending.choice, {
      picks,
      confirmed: true,
    })
    this.changed()
    return next
  }

  /** Drops the waiting operation: nothing changes */
  cancelOperation() {
    if (!this.pendingOperation) return
    this.pendingOperation = null
    this.changed()
  }

  /**
   * Runs an operation on the selection as one undo step. Returns what is selected afterwards, or
   * undefined if the operation does not apply or cannot run now, or asks first (`Operation.confirm`: it waits in
   * `pendingOperation` for the dialog, and `asked` carries the mapper's picks when it runs). An operation with `start` asks for more
   * input: it starts its own mode (ADR 0011), and `run` is not called. The selection is then kept.
   */
  runOperation(
    operation: Operation,
    at?: [number, number],
    choice?: string,
    asked?: { picks: Readonly<Record<string, string>>; confirmed: true },
  ) {
    const context = this.operationContext(at, choice, asked?.picks)
    if (this.draw.active || this.selectedIds.some((id) => this.isReadOnly(id))) return
    if (!operation.applies(context) || operation.disabled(context)) return
    // an operation that asks first (`confirm`): the dialog runs it again with the mapper's picks
    if (!asked && operation.confirm?.(context)) {
      this.pendingOperation = {
        operation,
        ...(at && { at }),
        ...(choice !== undefined && { choice }),
      }
      this.changed()
      return
    }
    if (operation.start) {
      operation.start(context, { engine: this, editor: this.options.editor })
      return this.selectedIds
    }
    const { actions, annotation, select } = operation.run(context)
    let next: readonly string[] = this.selectedIds
    this.change(() => {
      const { history } = this.data
      history.perform(...actions)
      const { graph } = history.staging
      // what was selected can be gone, and the operation knows what should be selected now
      next = (select?.(graph) ?? next).filter((id) => graph.hasEntity(id) !== undefined)
      history.commit({ annotation, selectedIDs: [...next] })
    })
    this.setSelected(next)
    // an operation can delete what the pointer is over
    if (this.hoverId && this.data.history.staging.graph.hasEntity(this.hoverId) === undefined)
      this.setHover(null)
    return next
  }

  // --- Modes ---

  private currentMode: Mode = 'browse'
  /**
   * Where the pointer was last seen over the map, set by the map view: what keys that act
   * "here" (paste, Space while drawing) use. `layers` are the layers that can be snapped to.
   */
  pointer?: { point: { x: number; y: number }; lon: number; lat: number; layers: string[] }
  /**
   * The modifier keys now (modifiers.ts). The map view and a window listener set them; drawing and dragging read them.
   * `setModifiers` is the one writer that also runs the preview again.
   */
  modifiers: Modifiers = { ...NO_MODIFIERS }
  /** Drawing lines and areas */
  readonly draw = new DrawTool(this)
  /** Moving and rotating the selection with the pointer */
  readonly transform = new TransformTool(this)

  /** What a click on the map does now */
  get mode() {
    return this.currentMode
  }

  // --- Module modes (module-mode.ts): a module takes the pointer on the map while its mode is on ---

  private readonly moduleSession = new ModuleModeSession({
    handleAt: (point, layers) => this.handleAt(point, layers),
    now: () => performance.now(),
    changed: () => this.moduleChanged(),
    snapAt: (point, skip) => this.moduleSnap(point, skip),
    modifiers: () => this.modifiers,
  })
  /**
   * Escape, Enter and Backspace end or steer a module mode: a window listener in the capture phase, so the editor's own
   * keys do not see a key the mode takes
   */
  private moduleKeys?: (event: KeyboardEvent) => void

  /** The module mode under way, if any. While it is, the shell's map view sends its pointer to the moduleMode* methods. */
  get moduleMode(): ModuleMode | undefined {
    return this.moduleSession.mode
  }

  /** True while a handle of the module mode is dragged: the map view ends the drag when the button goes up off the map */
  get moduleModeDragging(): boolean {
    return this.moduleSession.dragged
  }

  /**
   * Starts a module mode: the pointer on the map goes to `mode` until it ends (Escape, `exitModuleMode`, `setMode`, or
   * another mode). A drawing, a measure or a move under way is finished first, as a mode change does. The selection is
   * kept, and the clicks do not change it.
   */
  enterModuleMode(mode: ModuleMode) {
    this.cancelMeasure()
    if (this.draw.active) this.draw.finish()
    if (this.transform.active) this.transform.finish()
    this.moduleSession.enter(mode)
    if (this.moduleKeys === undefined && typeof window !== 'undefined') {
      const onKey = (event: KeyboardEvent) => {
        if (!this.moduleMode) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          this.exitModuleMode()
          return
        }
        // a key the mode takes (Enter, Backspace) is not the editor's: the editor's own handler does not see it
        const key = moduleKeyOf(event)
        if (key === undefined || !this.moduleSession.key(key)) return
        event.preventDefault()
        event.stopPropagation()
      }
      this.moduleKeys = onKey
      window.addEventListener('keydown', onKey, true)
    }
  }

  /** Ends the module mode under way, or only the one with this id (a no-op when another, or none, is under way) */
  exitModuleMode(id?: string) {
    this.moduleSession.exit(id)
  }

  /**
   * A press on the map while a module mode is on: a handle of the mode starts a drag (true: the map must not pan);
   * anywhere else nothing happens (false)
   */
  moduleModePress(point: ScreenPoint, lon: number, lat: number) {
    return this.moduleSession.press(point, lon, lat)
  }

  /** The pointer moved over the map while a module mode is on (a handle drag follows it). `point` is the pixel. */
  moduleModeMove(point: ScreenPoint, lon: number, lat: number) {
    this.moduleSession.move(point, lon, lat)
  }

  /** The button went up while a module mode is on: ends a handle drag */
  moduleModeRelease(lon: number, lat: number) {
    this.moduleSession.release(lon, lat)
  }

  /** A click on the map while a module mode is on: goes to the mode, not to the selection. `point` is the pixel. */
  moduleModeClick(point: ScreenPoint, lon: number, lat: number) {
    this.moduleSession.click(point, lon, lat)
  }

  /**
   * What a module mode's snap sees: the features under the pixel in the layers the pointer uses (`pointer.layers`, set
   * by the map view on each move and click). Nothing without a pointer.
   */
  private moduleSnap(point: ScreenPoint, skip: ReadonlySet<string>) {
    const layers = this.pointer?.layers ?? []
    return layers.length > 0 ? this.snapAt(point, layers, skip) : undefined
  }

  /**
   * Runs after the mode started or ended: highlight, listeners. The cursor is not set here: the map view
   * reads `moduleMode` and gives the map its cursor, so there is one writer of it.
   */
  private moduleChanged() {
    if (!this.moduleMode) this.removeModuleKeys()
    this.pushHighlight()
    this.changed()
  }

  private removeModuleKeys() {
    if (this.moduleKeys !== undefined && typeof window !== 'undefined')
      window.removeEventListener('keydown', this.moduleKeys, true)
    this.moduleKeys = undefined
  }

  /** The handle under a pixel: the `handle` property of the first feature of `layers` there */
  private handleAt(point: ScreenPoint, layers: readonly string[]): string | undefined {
    const map = this.map
    if (!map) return undefined
    const present = layers.filter((layer) => map.getLayer(layer))
    if (present.length === 0) return undefined
    const [feature] = map.queryRenderedFeatures([point.x, point.y], { layers: present })
    const handle = feature?.properties?.handle
    return typeof handle === 'string' ? handle : undefined
  }

  /**
   * Changes the mode. A way that is being drawn is finished first, as iD does, and so is a move
   * or rotation. `move` and `rotate` need a selection that can be changed; without one the mode
   * stays as it is and false is returned.
   */
  setMode(mode: Mode) {
    // a module mode is a mode of its own: a mode the editor changes to ends it, as a measure ends
    if (this.moduleMode) this.exitModuleMode()
    if (mode === this.currentMode) return true
    // a measure is not a mode of its own: a mode the editor changes to ends it, without a value
    this.cancelMeasure()
    if (this.draw.active) this.draw.finish()
    if (this.transform.active) this.transform.finish()
    this.setGuides([])
    if ((mode === 'move' || mode === 'rotate') && !this.transform.begin(mode, this.selectedIds))
      return false
    this.currentMode = mode
    this.pushHighlight()
    this.changed()
    return true
  }

  /**
   * The keys changed. While a line or an area is drawn, its preview node is placed again at the pointer, and while a
   * vertex is dragged the last aimed move is made again, so a key press shows at once (Alt frees a drag, Shift
   * can start an angle). A module mode gets the pointer's move again, so its preview follows too (the rectangle's
   * rounding). Nothing is redone when the state is the same.
   */
  setModifiers(next: Modifiers) {
    if (sameModifiers(this.modifiers, next)) return
    this.modifiers = { ...next }
    const at = this.pointer
    if (this.draw.active && at) this.draw.move(at.point, at.layers)
    else if (this.moduleMode && at) this.moduleSession.move(at.point, at.lon, at.lat)
    this.dragging.refresh()
  }

  /**
   * Asks the `draw.constraint` items where a node placed at this screen point goes. Returns that place in lon/lat, and
   * shows the guides and labels it gives. Without a result they are cleared. ADR 0011.
   */
  constrainPlacement(
    kind: 'draw' | 'drag',
    point: Point,
    neighbours: Neighbour[],
  ): Loc | undefined {
    const map = this.map
    const items = this.options.editor.registry('draw.constraint').list()
    const placed =
      map && applyConstraints(map, items, { kind, point, neighbours, modifiers: this.modifiers })
    this.setGuides(placed?.guides ?? [], placed?.labels ?? [])
    return placed?.loc
  }

  /** The guide lines and labels a constraint draws, on their own source (layers.ts `guides`). None: the source is emptied. */
  private guidesShown = false
  setGuides(lines: [Loc, Loc][], labels: { at: Loc; text: string }[] = []) {
    // a pointer move with no guides on the map is the common case: no empty update for it
    if (lines.length === 0 && labels.length === 0 && !this.guidesShown) return
    const source = this.map?.getSource<GeoJSONSource>(SOURCES.guides)
    if (!source) return
    this.guidesShown = lines.length > 0 || labels.length > 0
    void source.setData({
      type: 'FeatureCollection',
      features: [
        ...lines.map(([a, b]) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'LineString' as const, coordinates: [a, b] },
        })),
        // the labels are points of the same source; the layers filter them by geometry type
        ...labels.map(({ at, text }) => ({
          type: 'Feature' as const,
          properties: { label: text },
          geometry: { type: 'Point' as const, coordinates: at },
        })),
      ],
    })
  }

  // --- Copy and paste (clipboard.ts) ---

  readonly clipboard = new Clipboard(this)
  get canPaste() {
    return this.clipboard.canPaste
  }
  copy() {
    return this.clipboard.copy()
  }
  paste(lon: number, lat: number) {
    return this.clipboard.paste(lon, lat)
  }

  // --- Creating and deleting ---

  /**
   * Adds a node to the way under this screen position, on its line, as a double click on a way
   * does in iD. Returns the id of the new node, or undefined if there is no way to add to.
   */
  insertNode(point: { x: number; y: number }, layerIds: string[]) {
    const wayId = this.pick(point, layerIds)
    if (wayId?.[0] !== 'w' || this.isReadOnly(wayId)) return undefined
    const way = this.data.way(wayId)
    const on = way && nearestOnWay(this, way, point)
    // a double click inside an area is not on its line
    if (!on) return undefined
    return this.addNodeOn(on)
  }

  /**
   * Adds a new node on the line of a way, between the two nodes of `on`, as a node of that way. One
   * undo step. Returns the id of the new node.
   */
  addNodeOn(on: { loc: Loc; edge: [string, string] }) {
    let id = ''
    this.change(() => {
      const node = new OsmNode(this.data.context, { loc: on.loc })
      this.data.history.perform(actionAddEntity(node), actionAddMidpoint(on, node))
      id = node.id
      this.data.history.commit({ annotation: m.undo_added_node_to_way(), selectedIDs: [id] })
    })
    return id
  }

  /** Adds a standalone point and returns its id (negative, as for every new entity). One undo step. */
  addPoint(lon: number, lat: number, tags: Tags = {}) {
    const node = new OsmNode(this.data.context, {
      loc: [lon, lat],
      tags: { ...this.levelTags(), ...tags },
    })
    this.edit(actionAddEntity(node), m.undo_added_point(), [node.id])
    return node.id
  }

  /** Performs an action as one undo step and redraws what it changed */
  private edit(action: Action, annotation: string, selectedIDs: string[]) {
    const { history } = this.data
    this.change(() => {
      history.perform(action)
      history.commit({ annotation, selectedIDs })
    })
  }

  // --- Redrawing ---

  private redraw(entities: Iterable<{ id: string; moved: boolean }>) {
    return redrawEntities(this.data, this.builder, this.featureSource, entities)
  }

  /** Takes features out of the sources they are drawn in, in both tiers */
  private removeFeatures(remove: [SourceName, string][]) {
    let activeChanged = false
    for (const [name, featureId] of remove) {
      this.featureSource.delete(featureId)
      for (const tier of ['base', 'live', 'select'] as const) {
        const channel = this.sender.channels[tier][name]
        queueRemoval(channel, featureId)
        void this.sender.flush(channel)
      }
      this.sender.live[name].delete(featureId)
      if (this.activeCopies.delete(featureId)) activeChanged = true
    }
    if (activeChanged) this.flushActive()
  }

  /** Sends a batch the way an edit does: to the live tier, hiding the originals there */
  private sendBatch(batch: FeatureBatch) {
    this.hideOriginals(batch)
    this.push(batch, 'live')
  }

  // --- Undo and redo ---

  /** What undo and redo would do now, with the annotations of the edits they would step over */
  undoState() {
    const { history } = this.data
    const undoLabel = history.getUndoAnnotation()
    const redoLabel = history.getRedoAnnotation()
    return {
      canUndo: undoLabel !== undefined,
      canRedo: redoLabel !== undefined,
      undoLabel,
      redoLabel,
    }
  }

  /** True while a drag, a drawing or a move is under way: the history is not stepped through then */
  private busy() {
    return (
      this.dragged !== undefined ||
      this.moduleSession.dragged ||
      this.draw.active ||
      this.transform.active ||
      this.measuring
    )
  }

  /** Takes back the last edit and redraws what it changed. Does nothing while a vertex is dragged. */
  undo() {
    if (this.busy()) return
    // a mode that keeps its work outside the history (the resize box): taking that back is the step, so the mode ends
    if (this.moduleMode?.endsOnUndo) return this.exitModuleMode()
    if (this.data.history.getUndoAnnotation() === undefined) return
    // a module mode holds ids of what the step may take back (a rectangle's corner): it ends, as iD leaves a mode
    if (!this.moduleMode?.staysOnUndo) this.exitModuleMode()
    this.change(() => this.data.history.undo())
    this.keepSelectionAfterStep()
  }

  /** Puts back the edit that the last undo took back, and redraws what it changed. */
  redo() {
    if (this.busy()) return
    if (this.moduleMode?.endsOnUndo) return this.exitModuleMode()
    if (this.data.history.getRedoAnnotation() === undefined) return
    if (!this.moduleMode?.staysOnUndo) this.exitModuleMode()
    this.change(() => this.data.history.redo())
    this.keepSelectionAfterStep()
  }

  /**
   * What iD does after an undo or a redo (modes/select.js, `checkSelectedIDs` on the history's `undone` and
   * `redone` events): the selection stays as it is, without the ids the step took away, and when none is left
   * iD goes to browse mode, which is an empty selection here. The ids of the edits' `selectedIDs` are not used:
   * iD keeps them for a saved history only (core/history.js), so an undo selects nothing new.
   */
  private keepSelectionAfterStep() {
    const { graph } = this.data.history.staging
    this.setSelected(this.selectedIds.filter((id) => graph.hasEntity(id) !== undefined))
  }

  /**
   * Groups changes of the history: runs `step` (actions with or without a commit, a revert, undo or
   * redo) and then redraws every entity its differences name, each once. A change made outside
   * of `change`, for example by a module through `editor.history`, is redrawn as well, one
   * difference at a time. `notify: false` leaves React alone, for changes on every pointer move.
   */
  change(step: () => void, notify = true) {
    if (this.collecting) {
      // already inside a group: its end redraws
      step()
      return
    }
    const differences: Difference[] = []
    this.collecting = differences
    try {
      step()
    } catch (error) {
      // an action that fails half-way must not leave its first half to be committed with the
      // next edit: take the work in progress back, then tell the caller
      this.data.history.revert()
      throw error
    } finally {
      this.collecting = undefined
      this.redrawDifferences(differences)
    }
    if (notify) this.changed()
  }

  /** The differences of the group that is running, see `change` */
  private collecting?: Difference[]

  /** Every change of the history arrives here. Created entities get their features, deleted ones lose them. */
  private onStagingChange(difference: Difference) {
    if (this.collecting) {
      this.collecting.push(difference)
      return
    }
    this.redrawDifferences([difference])
    this.changed()
  }

  private redrawDifferences(differences: Difference[]) {
    // the members of a selected relation are its members now: a member added or removed changes the set
    const relationChanged = differences.some((difference) =>
      [...difference.changes.keys()].some((id) => id[0] === 'r' && this.selectedSet.has(id)),
    )
    if (relationChanged) {
      this.selectionRelated = this.relatedOfSelection()
      this.syncRelated()
    }
    const moved = movedOf(differences)
    if (moved.size === 0) return
    const { batch, remove } = this.redraw(
      [...moved].map(([id, isMoved]) => ({ id, moved: isMoved })),
    )
    this.removeFeatures(remove)
    this.sendBatch(batch)
    // the shape points of the selection follow its nodes, when one of them or a selected way changed
    let shapeRefreshed = false
    for (const id of moved.keys())
      if (this.shapeNodes.has(id) || this.selectedSet.has(id)) {
        this.refreshShape()
        shapeRefreshed = true
        break
      }
    // the hovered feature's outline follows it too (an undo under a resting pointer), and goes with it. `moved` names the
    // nodes, not their ways, so it is made again on any change while something is hovered: one feature, cheap.
    if (this.hoverId && !shapeRefreshed) {
      if (this.data.history.staging.graph.hasEntity(this.hoverId) === undefined) this.setHover(null)
      else this.refreshHoverOutline()
    }
    // feature state belongs to a source: a feature that changed its source needs it again
    if (remove.some(([, featureId]) => this.selectedSet.has(featureId)))
      queueMicrotask(() => this.applyHighlight([], 'selected'))
    let relatedGone = false
    let focusGone = false
    for (const [, featureId] of remove) {
      relatedGone = this.appliedRelated.delete(featureId) || relatedGone
      focusGone = this.appliedFocus.delete(featureId) || focusGone
    }
    if (relatedGone) queueMicrotask(() => this.syncRelated())
    if (focusGone) queueMicrotask(() => this.syncFocus())
  }

  // --- Dragging a vertex (drag.ts) ---

  readonly dragging = new DragTool(this)
  get dragged() {
    return this.dragging.node
  }
  get dragRefusal() {
    return this.dragging.refusal
  }
  snapAt(point: Point, layers: string[], skip: ReadonlySet<string>) {
    return this.dragging.snapAt(point, layers, skip)
  }
  isDraggable(id: string | null): id is string {
    return this.dragging.isDraggable(id)
  }
  dragTo(
    id: string,
    lon: number,
    lat: number,
    aim?: { point: Point; layers: string[]; free: boolean },
  ) {
    this.dragging.dragTo(id, lon, lat, aim)
  }
  settleDrag() {
    return this.dragging.settleDrag()
  }
  stopDrag() {
    this.dragging.stopDrag()
  }
  endDrag() {
    return this.dragging.endDrag()
  }

  // --- Relations: members highlighted, zoom to them, load them in full ------------

  private membersOf = (relationId: string) => this.data.relation(relationId)?.members

  /** What a relation covers on the map: its members, and their members one level down (see related.ts) */
  relatedOf(id: string) {
    return relatedIds(id, this.membersOf)
  }

  // --- The camera: turning and fitting (camera.ts) ---

  readonly camera: Camera
  get turnedAt() {
    return this.camera.turnedAt
  }
  get turning() {
    return this.camera.turning
  }
  startTurn(point: Point) {
    this.camera.startTurn(point)
  }
  moveTurn(point: Point) {
    this.camera.moveTurn(point)
  }
  endTurn() {
    this.camera.endTurn()
  }
  turnBy(degrees: number) {
    this.camera.turnBy(degrees)
  }
  resetNorth() {
    this.camera.resetNorth()
  }
  fitTo(ids: readonly string[]) {
    return this.camera.fitTo(ids)
  }
  /** Centres one way (Camera.centerOn) */
  centerOn(id: string) {
    return this.camera.centerOn(id)
  }
  /** Whether any of these entities is in the view (Camera.inView); read again after the map moved */
  inView(ids: readonly string[]) {
    return this.camera.inView(ids)
  }

  /** Relation members of the selection: a selected relation's members are related */
  private selectionRelated: readonly string[] = []
  /** Ids the inspector asked to be related: a relation row, or a member row (setRelated) */
  private hoverRelated: readonly string[] = []
  /** Every id that should carry the `related` state now */
  private wantedRelated: ReadonlySet<string> = new Set()
  /** The ids that carry the `related` state on the map */
  private appliedRelated = new Set<string>()
  /** The ids the relation open beside the inspector asked to be focused (setFocus) */
  private focusIds: readonly string[] = []
  /** Every id that should carry the `focus` state now */
  private wantedFocus: ReadonlySet<string> = new Set()
  /** The ids that carry the `focus` state on the map */
  private appliedFocus = new Set<string>()

  /**
   * Highlights these entities as related: a calmer halo than hover. Replaces the set given before;
   * `null` clears it. The members of a selected relation are related on their own, while it is
   * selected. Only the feature state changes: no feature is rebuilt.
   */
  setRelated(ids: readonly string[] | null) {
    this.hoverRelated = ids ?? []
    this.syncRelated()
  }

  /** Sets and clears the `related` state so that the map shows `wantedRelated`; only what changed is touched */
  private syncRelated() {
    this.wantedRelated = new Set([...this.selectionRelated, ...this.hoverRelated])
    this.syncFeatureState('related', this.wantedRelated, this.appliedRelated)
  }

  /**
   * Highlights these entities as the relation open beside the inspector: a stronger violet glow than
   * `related` (layers.ts, the focus layers), so the relation's members stand out on the map. Replaces the
   * set given before; `null` clears it. Only the feature state changes: no feature is rebuilt.
   */
  setFocus(ids: readonly string[] | null) {
    this.focusIds = ids ?? []
    this.syncFocus()
  }

  /** Sets and clears the `focus` state so that the map shows `wantedFocus`; only what changed is touched */
  private syncFocus() {
    this.wantedFocus = new Set(this.focusIds)
    this.syncFeatureState('focus', this.wantedFocus, this.appliedFocus)
  }

  /**
   * Makes the feature state `key` of each loaded id in `wanted` on, and clears it on each id in `applied`
   * that is no longer wanted. `applied` is kept up to date. Shared by `related` and `focus`.
   */
  private syncFeatureState(
    key: 'related' | 'focus',
    wanted: ReadonlySet<string>,
    applied: Set<string>,
  ) {
    const { map } = this
    if (!map) return
    // deleting the current entry while a Set is walked is safe
    for (const id of applied) {
      if (wanted.has(id)) continue
      this.paintState(id, key, false)
      applied.delete(id)
    }
    for (const id of wanted) {
      if (applied.has(id) || !this.featureSource.has(id)) continue
      this.paintState(id, key, true)
      applied.add(id)
    }
    map.triggerRepaint()
  }

  /** Sets a feature state of a loaded feature in the big source and in the live tier, as applyHighlight does */
  private paintState(id: string, key: 'related' | 'focus', on: boolean) {
    const name = this.featureSource.get(id)
    if (!name || !this.map) return
    this.map.setFeatureState({ source: SOURCES[name], id }, { [key]: on })
    this.map.setFeatureState({ source: EDIT_SOURCES[name], id }, { [key]: on })
  }

  /** The members of every selected relation, as the selection's related set */
  private relatedOfSelection() {
    const out = new Set<string>()
    for (const id of this.selectedIds)
      if (id[0] === 'r') for (const x of this.relatedOf(id)) out.add(x)
    return [...out]
  }

  // --- Hover and selection ---------------------------------------------------

  setHover(id: string | null) {
    if (id === this.hoverId) return
    const previous = this.hoverId
    this.hoverId = id
    this.applyHighlight(previous ? [previous] : [], 'hover')
    this.refreshHoverOutline()
    this.syncActive()
    for (const listener of this.hoverListeners) listener()
  }

  /**
   * Selects one entity, several, or nothing. This is the one place that changes the selection, so every
   * change, whatever its cause (a click, an operation, a filter that hides the feature, a paste, a reload
   * after an upload), reaches the `subscribe` listeners through `changed()`. The shell's URL mirror relies
   * on that (selection.ts). A call that changes nothing notifies nobody.
   */
  setSelected(selection: string | readonly string[] | null) {
    const ids =
      selection === null ? [] : typeof selection === 'string' ? [selection] : [...selection]
    const previous = this.selectedIds
    if (ids.length === previous.length && ids.every((id, i) => id === previous[i])) return
    this.previousSelectedIds = previous
    this.selectedIds = ids
    this.selectedSet = new Set(ids)
    this.relockUnselected()
    this.syncSelectTier(previous, ids)
    this.syncActive()
    this.tiles.keepRelations(ids)
    this.applyHighlight(previous, 'selected')
    this.selectionRelated = this.relatedOfSelection()
    this.syncRelated()
    this.changed()
  }

  /**
   * Stops what the engine has in flight: map data tiles and relation loads are aborted, and the timer for
   * the next request is cleared. For an engine that is not used any more.
   */
  destroy() {
    this.removeModuleKeys()
    this.presetsHold.destroy()
    this.tiles.destroy()
  }

  /** The ids that are selected (what was asked for; `selected()` is what the map shows) */
  get selection() {
    return this.selectedIds
  }

  /** The selection before the current one (drawing reads it: draw.ts, `sourceWayOf`) */
  get previousSelection(): readonly string[] {
    return this.previousSelectedIds
  }

  /** What is on screen as hovered or selected (lags the request by the time MapLibre needs to draw it) */
  hovered() {
    return this.shownHover ? [this.shownHover] : []
  }
  selected() {
    return this.shownSelected
  }

  private applyHighlight(previous: readonly string[], kind: 'hover' | 'selected') {
    const { map } = this
    if (!map) return
    const hoverId = this.hoverId
    const selectedIds = this.selectedIds
    const shown = () => {
      this.shownHover = hoverId
      // only what has a feature is on the map
      const before = this.shownSelected
      this.shownSelected = selectedIds.filter((id) => this.featureSource.has(id))
      // `selected()` changed after `changed()` ran: the components that read it (the level picker) read again.
      // Without this they read it only at the next change, and that can come much later.
      const same =
        before.length === this.shownSelected.length &&
        before.every((id, i) => id === this.shownSelected[i])
      if (!same) this.changed()
    }
    const set = (id: string | null, on: boolean) => {
      const name = id && this.featureSource.get(id)
      if (!name) return
      // a feature can be in the big source, in the live tier, or (hidden) in both; the copy the layers draw below the
      // data's floor has the same state (the halo, the pin); a line's centre point too (its centre glyph)
      for (const tier of [SOURCES[name], EDIT_SOURCES[name], SELECT_SOURCES[name]])
        for (const source of withCentres(tier))
          map.setFeatureState({ source, id: id! }, { [kind]: on })
    }
    for (const id of previous) set(id, false)
    for (const id of kind === 'hover' ? (hoverId ? [hoverId] : []) : selectedIds) set(id, true)
    if (kind === 'selected') {
      // the field that had the focus was about the selection before: it goes with it
      this.fieldOverlay = null
      this.fieldFeatures = []
      this.refreshShape()
    }
    // a feature that is not on the map changes nothing, so ask for a frame explicitly
    void map.once('render').then(shown)
    map.triggerRepaint()
  }

  private refreshShape() {
    const shape = selectionShape(this.data, this.selectedIds)
    this.shapeNodes = shape.nodes
    this.shapeFeatures = shape.features
    this.outlineFeatures = shape.outlines
    // a preview was for the selection and the data as they were
    this.previewFeatures = []
    this.hoverFeatures = hoverOutline(this.data, this.hoverId, this.selectedIds)
    this.pushHighlight()
  }

  /**
   * The hovered feature's outline, the selection's in one shape at one place, fainter: a click only makes it stronger
   * (Tobias, 2026-12-10). In the small highlight source, which is sent again on each hover change.
   */
  private refreshHoverOutline() {
    const features = hoverOutline(this.data, this.hoverId, this.selectedIds)
    if (features.length === 0 && this.hoverFeatures.length === 0) return
    this.hoverFeatures = features
    this.pushHighlight()
  }

  private hoverFeatures: Feature[] = []

  private shapeFeatures: Feature[] = []
  private outlineFeatures: Feature[] = []
  private previewFeatures: Feature[] = []

  /** The zoom the outlines were last sent at: a way's hull is made for one zoom (way-hull.ts) */
  private outlineZoom: number | undefined
  /** Whether a hull was sent: while one is shown, a zoom makes it again on the way (attach) */
  private hullShown = false

  private pushHighlight() {
    const map = this.map
    if (!map) return
    const zoom = map.getZoom()
    this.outlineZoom = zoom
    const outlines = [
      ...withHulls(this.hoverFeatures, zoom),
      ...withHulls(this.outlineFeatures, zoom),
    ]
    this.hullShown = outlines.some((feature) => feature.properties?.state === 'outline-hull')
    void map.getSource<GeoJSONSource>(SOURCES.highlight)?.setData({
      type: 'FeatureCollection',
      features: [
        ...outlines,
        ...this.shapeFeatures,
        ...this.previewFeatures,
        ...this.fieldFeatures,
        ...this.measure.features,
      ],
    })
  }

  private fieldOverlay: FieldOverlay | null = null
  private fieldFeatures: Feature[] = []

  /**
   * What a field that has the focus or the pointer on it is about, drawn on the selected way: a
   * side line or a width band (field-overlay.ts). Only for exactly one selected way. Nothing is
   * rebuilt per pointer move: this is one or two features. `null` takes it away.
   */
  setFieldOverlay(overlay: FieldOverlay | null) {
    this.fieldOverlay = overlay
    this.refreshFieldOverlay()
  }

  /**
   * The direction of the one selected way as the person sees it: the main direction of its part inside the map's view,
   * in degrees clockwise from the screen's up, in the way's drawing direction (way-heading.ts). The inspector's side
   * columns draw it. Undefined without a map, unless exactly one way is selected, or when none of it is in view.
   */
  selectedWayHeading(): number | undefined {
    const id = this.selectedIds.length === 1 ? this.selectedIds[0] : undefined
    const way = id?.[0] === 'w' ? this.data.way(id) : undefined
    const map = this.map
    if (!way || !map) return undefined
    const screen: Point2[] = []
    for (const nodeId of way.nodes) {
      const loc = this.data.node(nodeId)?.loc
      if (!loc) continue
      const at = map.project([loc[0], loc[1]])
      screen.push([at.x, at.y])
    }
    const container = map.getContainer()
    return visibleHeading(
      screen,
      { width: container.clientWidth, height: container.clientHeight },
      way.nodes[0] === way.nodes[way.nodes.length - 1],
    )
  }

  private refreshFieldOverlay() {
    // the field's overlay is kept as it is; while a measure runs it is not drawn (drawnFieldOverlay)
    const overlay = drawnFieldOverlay(this.fieldOverlay, this.measuring)
    const id = this.selectedIds.length === 1 ? this.selectedIds[0] : undefined
    if (overlay?.kind === 'cones') {
      // the cones the selected node would have with this value: a preview on top of its real ones
      const node = id?.[0] === 'n' ? this.data.node(id) : undefined
      const graph = this.data.history.staging.graph
      const features =
        node?.loc && this.map
          ? conePreviewFeatures(
              previewBearings(node, graph, overlay.key, overlay.value),
              [node.loc[0], node.loc[1]],
              node.geometry(graph) === 'vertex' ? 'vertex' : 'point',
            )
          : []
      if (features.length === 0 && this.fieldFeatures.length === 0) return
      this.fieldFeatures = features
      this.pushHighlight()
      return
    }
    const way = overlay && id?.[0] === 'w' ? this.data.way(id) : undefined
    const map = this.map
    const line: LonLat[] = []
    if (way) {
      for (const nodeId of way.nodes) {
        const loc = this.data.node(nodeId)?.loc
        if (loc) line.push([loc[0], loc[1]])
      }
    }
    const features =
      way && overlay && map && line.length >= 2
        ? fieldOverlayFeatures(overlay, line, {
            closed: way.nodes[0] === way.nodes[way.nodes.length - 1],
            viewport: {
              width: map.getContainer().clientWidth,
              height: map.getContainer().clientHeight,
            },
            project: (p) => {
              const at = map.project(p)
              return [at.x, at.y]
            },
          })
        : []
    if (features.length === 0 && this.fieldFeatures.length === 0) return
    this.fieldFeatures = features
    this.pushHighlight()
  }

  // --- Measuring a distance on the map, for a width field (measure.ts, measure-session.ts) ---

  readonly measure = new MeasureSession({
    busy: () => this.busy(),
    clearHover: () => this.setHover(null),
    refresh: () => {
      this.refreshFieldOverlay()
      this.pushHighlight()
      this.changed()
    },
    pushHighlight: () => this.pushHighlight(),
  })
  subscribeMeasure = this.measure.subscribe
  getMeasureVersion = this.measure.getVersion
  get measureSpots() {
    return this.measure.spots
  }
  get measuring() {
    return this.measure.active
  }
  get measureFeatures() {
    return this.measure.features
  }
  startMeasure(done: (metres: number | undefined) => void) {
    this.measure.begin(done)
  }
  measureClick(lon: number, lat: number) {
    this.measure.click(lon, lat)
  }
  measureMove(lon: number, lat: number, touch = false) {
    this.measure.move(lon, lat, touch)
  }
  cancelMeasure() {
    this.measure.cancel()
  }

  /**
   * Shows what an operation would do to the selection, before it runs: the outlines the selected
   * ways would have, drawn dashed over the map. `null` takes the preview away. Nothing is
   * changed: the operation's actions run on a copy of the graph that is thrown away.
   * Operations that move no node (reverse, split, ...) show nothing. An operation with its own `preview` (delete
   * segment) marks the lines it gives instead. `at`: where the edit menu was opened (`OperationContext.at`), `choice`:
   * the target picked in its flyout (`OperationContext.choice`).
   */
  previewOperation(operation: Operation | null, at?: [number, number], choice?: string) {
    // an operation that asks for input (`start`) has no preview: its `run` is not called
    const features =
      operation && !operation.start && !this.draw.active
        ? operationPreview(
            operation,
            this.operationContext(at, choice),
            this.data,
            this.selectedIds,
          )
        : []
    if (features.length === 0 && this.previewFeatures.length === 0) return
    this.previewFeatures = features
    this.pushHighlight()
  }

  /** The nodes that are shown as shape points now, to know when they have to be drawn again */
  private shapeNodes: ReadonlySet<string> = new Set()

  /** The feature a pointer at this pixel would hit, in iD's priority: vertex, point, line, area */
  pick(
    point: { x: number; y: number },
    layerIds: string[],
    tolerance = 6,
    /** Ids that are not picked, for example the way that is being drawn */
    skip?: ReadonlySet<string>,
  ) {
    return pickFeature(this, point, layerIds, tolerance, skip)
  }

  /**
   * Every feature at this pixel, each once: the one `pick` returns first, then the others by
   * layer priority and by size (pick-order.ts). For a click that lists what lies on top of each
   * other; not for pointer moves, as it reads the data of every candidate. Coinciding features
   * (two points at one place, a way and an area on its outline) are all there.
   */
  pickAll(point: { x: number; y: number }, layerIds: string[], tolerance = 6) {
    return pickAllFeatures(this, point, layerIds, tolerance)
  }

  stats() {
    const drawn = drawnCounts(this.map)
    return {
      entities: this.data.counts(),
      drawn,
      hidden: { ...this.builder.hidden },
      loaded: { ...this.metrics.features },
      metrics: { ...this.metrics },
    }
  }
}
