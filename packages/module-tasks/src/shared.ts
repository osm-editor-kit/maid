import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import { useSyncExternalStore } from 'react'
import { type Absence, Absences } from './absence.ts'

/** What the module's parts hand each other at run time: the map engine, once the map is up */
export type Shared = {
  engine?: MaidEngine
  /** Told when `engine` changes (setSharedEngine); a component reads the engine with useSharedEngine */
  engineListeners?: Set<() => void>
  /** The task elements that are not in OSM or could not be loaded, for the session (absence.ts); see absencesOf */
  absences?: Absences
}

/** The absent elements of the session, made on first use */
export function absencesOf(shared: Shared): Absences {
  shared.absences ??= new Absences()
  return shared.absences
}

/**
 * The absent elements for a component, by element id, as an external store: a new map after each change, so the
 * component renders again
 */
export function useAbsences(shared: Shared): ReadonlyMap<string, Absence> {
  const absences = absencesOf(shared)
  return useSyncExternalStore(absences.subscribe, absences.snapshot, absences.snapshot)
}

/** Sets the map engine and tells the components that read it: the controller calls it when the map comes and goes */
export function setSharedEngine(shared: Shared, engine: MaidEngine | undefined) {
  shared.engine = engine
  for (const listener of shared.engineListeners ?? []) listener()
}

// Outside the hook: the store's owner is `shared`, a hook argument must not be changed in the hook itself
function subscribeSharedEngine(shared: Shared, listener: () => void): () => void {
  shared.engineListeners ??= new Set()
  shared.engineListeners.add(listener)
  return () => shared.engineListeners?.delete(listener)
}

/**
 * The map engine for a component, as an external store: it renders again when the map comes up after it or the engine
 * is replaced. Handlers may still read `shared.engine` directly.
 */
export function useSharedEngine(shared: Shared): MaidEngine | undefined {
  return useSyncExternalStore(
    (listener) => subscribeSharedEngine(shared, listener),
    () => shared.engine,
    () => shared.engine,
  )
}
