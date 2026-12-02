import { create } from 'zustand'

/**
 * The bubble of a read-only feature: a click on a feature a filter makes read-only does not select it, it opens this
 * bubble at the place of the click (LockedBubble.tsx). One at a time; a click, a pan, a zoom, a selection, a mode or Escape closes it (LockedBubble.tsx).
 */
export type LockedBubble = { id: string; lon: number; lat: number }

const useLockedBubbleStore = create<{ bubble: LockedBubble | null }>()(() => ({ bubble: null }))

/** The open bubble, or null */
export const useLockedBubble = () => useLockedBubbleStore((s) => s.bubble)

/** Opens the bubble for a read-only feature at a place */
export const openLockedBubble = (bubble: LockedBubble) => useLockedBubbleStore.setState({ bubble })

/** Closes the bubble, if one is open: cheap enough for every map frame */
export const closeLockedBubble = () => {
  if (useLockedBubbleStore.getState().bubble) useLockedBubbleStore.setState({ bubble: null })
}
