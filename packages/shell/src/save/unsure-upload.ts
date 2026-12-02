/**
 * The guard after an upload whose outcome is unknown (Mapache's "unsure upload", crates/io/src/osmchange.rs): the
 * request left, but no answer came (the network dropped, the tab slept). The server may have applied it, and sending
 * the same edits again would make them twice. So saving waits until the mapper says they looked at their changesets
 * on the server. Mapache compares what was sent with the changeset by itself; `osm-api` keeps the changeset id to
 * itself, so here the mapper checks (docs/research/save-conflicts.md). Kept in memory: a reload loads the data again.
 */
import { useSyncExternalStore } from 'react'

/** Whether an upload failed without an answer of the server: no HTTP status (`osm-api` sets it as `cause`) */
export function outcomeUnknown(error: unknown) {
  return !(error instanceof Error && typeof error.cause === 'number')
}

const holder = { unsure: false }
const listeners = new Set<() => void>()

function set(unsure: boolean) {
  holder.unsure = unsure
  for (const listener of listeners) listener()
}

export const unsureUpload = {
  get: () => holder.unsure,
  /** The upload's answer never came */
  mark: () => set(true),
  /** The mapper checked their changesets, or an upload went through */
  clear: () => set(false),
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

export function useUnsureUpload() {
  return useSyncExternalStore(unsureUpload.subscribe, unsureUpload.get, unsureUpload.get)
}
