/**
 * Keeps `tilda_profile` in the URL and the profile of the checklist in step, with core's `useUrlSetting`, as the lenses
 * module does (module-lenses sync.ts). One difference, asked for by Tobias (2026-12-15): a link with a profile is also
 * remembered, so the campaign link switches a mapper for good. The default profile is left out of the URL.
 *
 * Mounted once in the map's content (index.ts), so a link is remembered before any way is selected.
 */
import type { UrlParamHandle } from '@osm-editor-kit/maid-core'
import { useUrlSetting } from '@osm-editor-kit/maid-core/react'
import type { RequirementsProfile } from '@tilda-geo/bicycle-infrastructure-tagging'
import { useEffect } from 'react'
import { profileActions, useChosenProfileId, useProfileRequest } from './profile-store.ts'
import { resolveProfile } from './profile.ts'

export function useProfileUrl(
  handle: UrlParamHandle<string>,
  profiles: readonly RequirementsProfile[],
  defaultId: string,
): void {
  const stored = useChosenProfileId()
  const request = useProfileRequest()
  const { value, fromLink, choose } = useUrlSetting(handle, {
    stored,
    fallback: defaultId,
    remember: profileActions.remember,
    resolve: (id) => resolveProfile(id, profiles, defaultId),
    ready: request === null,
    omitFallback: true,
  })

  useEffect(
    function showUrlProfile() {
      profileActions.setShown(value)
    },
    [value],
  )

  // a link with a profile is remembered (not done by the lenses: there a link never writes storage)
  useEffect(
    function rememberLinkedProfile() {
      if (fromLink && value !== stored) profileActions.remember(value)
    },
    [fromLink, value, stored],
  )

  useEffect(
    function writeRequestedProfile() {
      if (request === null) return
      choose(request.id)
      profileActions.answer(request)
    },
    [request, choose],
  )
}
