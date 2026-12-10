/**
 * Street-level photos as evidence, from any field: a field asks that the next "Use this photo" of the photo viewer
 * goes to one of its keys (the maxspeed field's `source:traffic_sign:mapillary`), and asks to show a photo by its id.
 * The module that has the viewer (street-imagery) reads both; neither module imports the other (ARCHITECTURE.md,
 * modules do not import each other). As `dock-request.ts`: this only carries the latest request.
 */
import { create } from 'zustand'

export type PhotoTarget = {
  /** The control that asked, so that only it clears the target when it goes (a `useId`) */
  owner: string
  /** The image key the photo's id is added to (`;` separated) */
  key: string
  /** What the photo shows, for the viewer's button ("the speed limit sign") */
  label: string
  /** The feature's tags now, to append to the key's ids */
  tags: Readonly<Record<string, string | undefined>>
  /** Writes the key's new value */
  onChange: (key: string, value: string) => void
}

type PhotoRequests = {
  target: PhotoTarget | null
  /** The latest "show this photo", numbered so that asking for the same photo again shows it again */
  show?: { id: string; serial: number }
}

const usePhotoRequestStore = create<PhotoRequests>(() => ({ target: null }))

/** Sets (or replaces) the target of "Use this photo" */
export function setPhotoTarget(target: PhotoTarget) {
  usePhotoRequestStore.setState({ target })
}

/** Removes the target when it is this owner's (a control that goes or is done) */
export function clearPhotoTarget(owner: string) {
  if (usePhotoRequestStore.getState().target?.owner === owner) {
    usePhotoRequestStore.setState({ target: null })
  }
}

/** The target for the viewer; null when no field asked */
export const usePhotoTarget = () => usePhotoRequestStore((state) => state.target)

/** The target read at a click, outside React */
export const getPhotoTarget = () => usePhotoRequestStore.getState().target

/** Asks the viewer to show the photo of this id */
export function showPhotoById(id: string) {
  usePhotoRequestStore.setState((state) => ({
    show: { id, serial: (state.show?.serial ?? 0) + 1 },
  }))
}

/** The latest request to show a photo, for the module with the viewer */
export const usePhotoShowRequest = () => usePhotoRequestStore((state) => state.show)
