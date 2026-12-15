/**
 * The profile of the TILDA checklist: the person's choice (stored in localStorage under `maid:tilda:profile`) and the
 * profile shown, which the URL sync (profile-sync.ts) writes from `tilda_profile`. The section reads the shown one.
 */
import { moduleStorage } from '@osm-editor-kit/maid-core'
import { z } from 'zod'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

const stored = z.object({ chosenId: z.string().nullable() })

/** A choice made in the section that the URL sync has not written yet. A new object for each choice. */
export type ProfileRequest = { id: string }

type ProfileState = {
  /** The profile chosen last, or by a link (stored); null: none, the default applies */
  chosenId: string | null
  /** The profile the checklist uses; the URL sync writes it. Not stored. Null before the sync ran. */
  shownId: string | null
  /** A choice in the section, until the sync writes it to the URL. Not stored. */
  request: ProfileRequest | null
}

const useProfileStore = create<ProfileState>()(
  persist((): ProfileState => ({ chosenId: null, shownId: null, request: null }), {
    name: 'maid:tilda:profile',
    version: 1,
    storage: createJSONStorage(() => moduleStorage()),
    partialize: ({ chosenId }) => ({ chosenId }),
    // a stored value that does not fit is not used
    merge: (persisted, current) => {
      const parsed = stored.safeParse(persisted)
      return parsed.success ? { ...current, ...parsed.data } : current
    },
  }),
)

export function useChosenProfileId() {
  return useProfileStore((state) => state.chosenId)
}

export function useShownProfileId() {
  return useProfileStore((state) => state.shownId)
}

export function useProfileRequest() {
  return useProfileStore((state) => state.request)
}

export const profileActions = {
  /** The person chose a profile in the section: the URL follows and the choice is remembered */
  choose: (id: string) => useProfileStore.setState({ request: { id } }),
  /** The sync has written the request: cleared, unless a newer one came in meanwhile */
  answer: (request: ProfileRequest) =>
    useProfileStore.setState((state) => (state.request === request ? { request: null } : {})),
  remember: (id: string) => useProfileStore.setState({ chosenId: id }),
  setShown: (id: string) => useProfileStore.setState({ shownId: id }),
}
