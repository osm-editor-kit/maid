/**
 * Whether the palette is open, and what was run in it lately. The store is private: components read it through the
 * hooks, code outside React through `paletteActions`.
 */
import { create } from 'zustand'

/** How many recent entries are kept. They last until the page is loaded again. */
const RECENTS = 4

type PaletteState = { open: boolean; recents: readonly string[] }

const usePaletteStore = create<PaletteState>()(() => ({ open: false, recents: [] }))

export const usePaletteOpen = () => usePaletteStore((state) => state.open)
export const usePaletteRecents = () => usePaletteStore((state) => state.recents)

/** The same as a snapshot, for event handlers */
export const isPaletteOpen = () => usePaletteStore.getState().open

/** Calls the listener each time the palette opens. Returns a function that stops it. */
export const onPaletteOpened = (listener: () => void) =>
  usePaletteStore.subscribe((state, previous) => {
    if (state.open && !previous.open) listener()
  })

export const paletteActions = {
  setOpen: (open: boolean) => usePaletteStore.setState({ open }),
  remember: (id: string) =>
    usePaletteStore.setState(({ recents }) => ({
      recents: [id, ...recents.filter((each) => each !== id)].slice(0, RECENTS),
    })),
}
