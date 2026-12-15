import { create, useStore } from 'zustand'

// The filter states before and after each change, so the filter panel can undo and redo them (Tobias, 2026-12-15): a
// change of the filters has no undo of its own, the edit history is only for the map's data. Kept in memory for the
// page; a reload starts again. A state is the filters' URL parameter ("" is the defaults).

const LIMIT = 20

type FilterHistory = {
  past: readonly string[]
  future: readonly string[]
  actions: {
    /** A change from `before`: it is the new last step, and what was undone cannot be redone any more */
    record: (before: string) => void
    /** Takes the last step back from `now`; returns the state to go to */
    undo: (now: string) => string | undefined
    /** Takes the last undone step again from `now`; returns the state to go to */
    redo: (now: string) => string | undefined
  }
}

const filterHistory = create<FilterHistory>()((set, get) => ({
  past: [],
  future: [],
  actions: {
    record: (before) =>
      set((state) => ({
        past: state.past.at(-1) === before ? state.past : [...state.past, before].slice(-LIMIT),
        future: [],
      })),
    undo: (now) => {
      const { past, future } = get()
      const to = past.at(-1)
      if (to !== undefined) set({ past: past.slice(0, -1), future: [...future, now] })
      return to
    },
    redo: (now) => {
      const { past, future } = get()
      const to = future.at(-1)
      if (to !== undefined) set({ future: future.slice(0, -1), past: [...past, now] })
      return to
    },
  },
}))

/** The states an undo and a redo would go to; undefined where there is none */
export function useFilterSteps() {
  const past = useStore(filterHistory, (state) => state.past.at(-1))
  const future = useStore(filterHistory, (state) => state.future.at(-1))
  return { undoTo: past, redoTo: future }
}

/** Records, undoes and redoes. Called from event handlers, never during render. */
export const filterHistoryActions = filterHistory.getState().actions
