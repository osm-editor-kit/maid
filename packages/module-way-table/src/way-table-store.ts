/**
 * The table's UI state: how many ways each side shows, the junction choices, the rows that differ only and the folded
 * groups (docs/research/way-table.md, 4.3, 4.7, 4.11). No data here: the table reads the graph. One store per module (the module makes it in its setup).
 *
 * The store is private: components read it with the named hooks below and act through `actions`.
 */
import { createStore, useStore } from 'zustand'
import type { GroupId } from './rows.ts'

/** Ways added by "Show 3 more" */
export const SHOW_MORE_STEP = 3

/** The most ways per side the table shows (the design's limit) */
export const MAX_PER_SIDE_LIMIT = 9

/** Junction node id to the way id chosen to continue through it */
export type Choices = Readonly<Record<string, string>>

export type WayTableActions = {
  /** Shows more ways on both sides of a reference, up to `MAX_PER_SIDE_LIMIT` */
  readonly showMore: (referenceId: string) => void
  readonly choose: (referenceId: string, nodeId: string, wayId: string) => void
  readonly forgetChoices: (referenceId: string) => void
  readonly toggleOnlyDiffering: () => void
  readonly toggleGroup: (group: GroupId) => void
}

export type WayTableState = {
  /** Ways per side before "Show more" (the module's option, 3 at first) */
  readonly defaultLimit: number
  /** Ways per side shown for a reference, when the person asked for more */
  readonly limits: Readonly<Record<string, number>>
  readonly choices: Readonly<Record<string, Choices>>
  readonly onlyDiffering: boolean
  /** True for a group the person folded */
  readonly folded: Readonly<Partial<Record<GroupId, boolean>>>
  readonly actions: WayTableActions
}

export function createWayTableStore(defaultLimit: number) {
  return createStore<WayTableState>()((set, get) => ({
    defaultLimit,
    limits: {},
    choices: {},
    onlyDiffering: false,
    folded: {},
    actions: {
      showMore: (referenceId) => {
        const { limits, defaultLimit: fallback } = get()
        const current = limits[referenceId] ?? fallback
        const next = Math.min(MAX_PER_SIDE_LIMIT, current + SHOW_MORE_STEP)
        set({ limits: { ...limits, [referenceId]: next } })
      },
      choose: (referenceId, nodeId, wayId) => {
        const { choices } = get()
        const own = { ...choices[referenceId], [nodeId]: wayId }
        set({ choices: { ...choices, [referenceId]: own } })
      },
      forgetChoices: (referenceId) => {
        const { choices } = get()
        const rest = { ...choices }
        delete rest[referenceId]
        set({ choices: rest })
      },
      toggleOnlyDiffering: () => set({ onlyDiffering: !get().onlyDiffering }),
      toggleGroup: (group) => {
        const { folded } = get()
        set({ folded: { ...folded, [group]: !folded[group] } })
      },
    },
  }))
}

export type WayTableStore = ReturnType<typeof createWayTableStore>

/** Ways per side the table shows for a reference */
export function useWayTableLimit(store: WayTableStore, referenceId: string): number {
  return useStore(store, (state) => state.limits[referenceId] ?? state.defaultLimit)
}

export function useWayTableChoices(store: WayTableStore, referenceId: string): Choices {
  return useStore(store, (state) => state.choices[referenceId] ?? EMPTY_CHOICES)
}

export function useWayTableOnlyDiffering(store: WayTableStore): boolean {
  return useStore(store, (state) => state.onlyDiffering)
}

export function useWayTableFolded(store: WayTableStore): WayTableState['folded'] {
  return useStore(store, (state) => state.folded)
}

export function useWayTableActions(store: WayTableStore): WayTableActions {
  return useStore(store, (state) => state.actions)
}

const EMPTY_CHOICES: Choices = {}
