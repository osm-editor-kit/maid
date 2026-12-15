/**
 * The OSM elements of tasks that are not in the data after the map loaded their place: deleted in OSM (the API
 * answers 410 Gone), never there (404), or not to be had right now (no answer, another status). A mapper otherwise
 * sees a task whose way never appears and does not know why (a report of 2026-12-15: a street of a list was deleted
 * meanwhile).
 *
 * Kept for the session, by element id, in the module's `Shared`: the list's rows show what is known without opening
 * the task, and no element is asked for twice. Only the current task's elements are looked up, one request each
 * (`/way/ID/full`, as a link with `id=` loads its feature) and, for a deleted one, its history for who and when.
 */
import type { OsmJsonElement } from '@osm-editor-kit/maid-model'
import { ElementLoadError } from '@osm-editor-kit/maid-renderer'

/** Why an element of a task is not in the data */
export type Absence =
  | { kind: 'checking' }
  | {
      kind: 'deleted'
      /** Who deleted it, when, in which changeset and as which version: from its history, when that answered */
      user?: string
      timestamp?: string
      changeset?: number
      version?: number
    }
  | { kind: 'not-found' }
  | { kind: 'failed'; reason: string }

/** What a lookup needs of the map engine */
export type ElementSource = {
  entity(id: string): unknown
  loadEntity(id: string): Promise<unknown>
  elementHistory(id: string): Promise<OsmJsonElement[]>
}

/**
 * The absent elements of the session and who listens to them. Each change makes a new map: it is the snapshot of
 * `useSyncExternalStore`, and a component memoized by the React Compiler renders again on a new one (it would not on
 * the same object changed inside).
 */
export class Absences {
  private byId: ReadonlyMap<string, Absence> = new Map()
  private listeners = new Set<() => void>()

  get(id: string): Absence | undefined {
    return this.byId.get(id)
  }

  set(id: string, absence: Absence | undefined) {
    const next = new Map(this.byId)
    if (absence) next.set(id, absence)
    else next.delete(id)
    this.byId = next
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** The absences as they are now: a new map after each change */
  snapshot = (): ReadonlyMap<string, Absence> => this.byId
}

/** An element the API can answer: `n1`, `w2`, `r3`; not a new feature (`n-1`) */
export function isOsmElement(id: string): boolean {
  return /^[nwr]\d+$/.test(id)
}

/** Whether an absence is final for the session: deleted or never there (not checking, not failed) */
export function isGone(absence: Absence | undefined): boolean {
  return absence?.kind === 'deleted' || absence?.kind === 'not-found'
}

/** What a failed load says: 410 deleted, 404 not there, anything else (no answer, 5xx, 429) failed */
export function absenceOfError(error: unknown): Absence {
  if (error instanceof ElementLoadError && error.status === 410) return { kind: 'deleted' }
  if (error instanceof ElementLoadError && error.status === 404) return { kind: 'not-found' }
  return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
}

/** Who deleted an element and when, from its versions: the last one, when it is not visible */
export function deletionOf(versions: readonly OsmJsonElement[]): Absence {
  const last = versions.at(-1)
  if (last?.visible !== false) return { kind: 'deleted' }
  return {
    kind: 'deleted',
    user: last.user,
    timestamp: last.timestamp,
    changeset: last.changeset,
    version: last.version,
  }
}

/**
 * Looks an element up that is not in the data: loads it, and on a refusal notes why. A deleted one also gets its
 * history, which only adds who and when: when that fails the element is still deleted. An element known to be
 * deleted or not found is not asked again; a failed one is (the "Try again" of the task).
 */
export async function lookUp(absences: Absences, source: ElementSource, id: string): Promise<void> {
  const known = absences.get(id)
  if (known && known.kind !== 'failed') return
  if (!isOsmElement(id) || source.entity(id) !== undefined) return
  absences.set(id, { kind: 'checking' })
  try {
    await source.loadEntity(id)
    absences.set(id, undefined)
  } catch (error) {
    let absence = absenceOfError(error)
    if (absence.kind === 'deleted') {
      absence = await source.elementHistory(id).then(deletionOf, () => absence)
    }
    absences.set(id, absence)
  }
}

/** What the wait needs of the map engine's tile loader */
export type TileState = {
  tiles: { firstLoadDone: boolean; inflight: number; osmZoom(): number }
  options: { minDataZoom: number }
}

const LOOK_MS = 300
const WAIT_MS = 10_000

/**
 * Calls `done` once the map's data for the view is in (or none is wanted below the data zoom, or after a while), so
 * an element the tiles bring is not asked for by itself. Returns a cancel, for a task left before.
 */
export function whenTilesSettled(engine: TileState, done: () => void): () => void {
  const started = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const look = () => {
    const { tiles } = engine
    const loaded = tiles.firstLoadDone && tiles.inflight === 0
    const nothingWanted = tiles.osmZoom() < engine.options.minDataZoom
    if (loaded || nothingWanted || Date.now() - started > WAIT_MS) done()
    else timer = setTimeout(look, LOOK_MS)
  }
  // the first look after the camera has started to move and asked for its tiles
  timer = setTimeout(look, LOOK_MS)
  return () => clearTimeout(timer)
}
