/**
 * The lists this browser keeps, for the overview in the dock and the count on its tab: read from the file cache when
 * the module starts and again after a list was opened or deleted. Its own small store: it lives beside the open list.
 */
import { orderHash, parseTaskFileText } from '@osm-editor-kit/maid-tasks'
import { createStore, useStore } from 'zustand'
import { countStatuses } from './list.ts'
import { type CachedFile, readMirror } from './local.ts'
import type { OpenDeps } from './open.ts'

/** How far a list is: `handled` tasks are no longer open (done, ignored or skipped), as in the list's head */
export type KeptProgress = { handled: number; total: number }

export type KeptList = Omit<CachedFile, 'text'> & { progress?: KeptProgress }

type OverviewState = {
  kept: KeptList[]
  /** The overview is shown instead of the open list ("<" beside the list's title) */
  browsing: boolean
}

export const overviewStore = createStore<OverviewState>()(() => ({ kept: [], browsing: false }))

export function useOverview<T>(pick: (state: OverviewState) => T): T {
  return useStore(overviewStore, pick)
}

/** The progress this browser kept for a list; undefined when the file or its statuses are gone or do not match */
async function keptProgress(
  deps: Pick<OpenDeps, 'cache' | 'storage'>,
  listKey: string,
): Promise<KeptProgress | undefined> {
  const cached = await deps.cache.load(listKey)
  if (!cached) return undefined
  const parsed = parseTaskFileText(cached.text)
  if (!parsed.ok) return undefined
  const total = parsed.file.features.length
  const saved = await readMirror(deps.storage, listKey, orderHash(parsed.file), total)
  // no statuses kept yet: every task is open
  if (!saved) return { handled: 0, total }
  const counts = countStatuses(saved.statuses)
  return { handled: counts.total - counts.open, total }
}

/** Reads the kept lists again with their progress (IndexedDB and the module storage, no request) */
export async function refreshKept(deps: Pick<OpenDeps, 'cache' | 'storage'>) {
  const files = await deps.cache.list()
  const kept = await Promise.all(
    files.map(async (file) => ({ ...file, progress: await keptProgress(deps, file.listKey) })),
  )
  overviewStore.setState({ kept })
}

export function setBrowsing(browsing: boolean) {
  overviewStore.setState({ browsing })
}
