// TILDA bike infrastructure: an inspector section on every highway that shows how TILDA (tilda-geo.de) classifies the
// way and each side, asks what makes an incomplete category exact, plans the tags for another category ("Change to"),
// and lists the attributes a dataset needs. The UX of the TILDA box of the iD Radnetz Berlin fork; the logic is
// @tilda-geo/bicycle-infrastructure (TILDA's processing) and @tilda-geo/bicycle-infrastructure-tagging (planner,
// required attributes, texts). No network request: everything runs on the tags of the loaded data.
import { defineModule } from '@osm-editor-kit/maid-core'
import type { InspectorSectionProps } from '@osm-editor-kit/maid-ui'
import type { RequirementsProfile } from '@tilda-geo/bicycle-infrastructure-tagging'
import { tildaGeo } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/tilda-geo'
import { createElement } from 'react'
import { m } from './messages.ts'
import { useProfileUrl } from './profile-sync.ts'
import { PROFILE_PARAM, parseAsProfile, profileList } from './profile.ts'
import { TildaSection } from './TildaSection.tsx'

export type TildaOptions = {
  /**
   * The default profile of the checklist: which attributes it asks for. Default: `tilda-geo`, only what TILDA itself
   * reads, for all of Germany (Tobias, 2026-11-20). The section's "Profile" switch offers it and the built-in ones
   * (`radnetz-berlin`); a link with `tilda_profile=<id>` picks one and is remembered (profile.ts).
   */
  profile?: RequirementsProfile
}

/** The TILDA section of a highway, and its profile switch. Switched on by the app's config. */
export function tilda(options: TildaOptions = {}) {
  const profiles = profileList(options.profile ?? tildaGeo)
  // the first of the list: the app's default, with the mapping rules of every profile
  const defaultProfile = profiles[0]!
  return defineModule({
    id: 'tilda',
    setup(api) {
      const profileUrl = api.urlParam<string>({
        name: PROFILE_PARAM,
        parser: parseAsProfile(profiles),
        options: { history: 'replace', clearOnDefault: false },
      })
      // the URL and the profile in step; in the map's content, so a link is remembered before a way is selected
      function TildaProfileSync() {
        useProfileUrl(profileUrl, profiles, defaultProfile.id)
        return null
      }
      api.register('map.content', { id: 'tilda-profile', component: TildaProfileSync })
      api.register('inspector.section', {
        id: 'tilda',
        title: m.tilda_title(),
        when: (entity) => entity.type === 'way' && entity.tags.highway !== undefined,
        disclosure: 'open',
        component: (props: InspectorSectionProps) =>
          createElement(TildaSection, { ...props, profiles, defaultProfile }),
      })
    },
  })
}

export {
  attributeDone,
  bothSidesKey,
  bothSidesUpdate,
  buildCards,
  mergeSides,
  openCount,
  type SideCard,
} from './cards.ts'
export { footwayNextTo, runsAlong, sideOf } from './footway.ts'
export { sidepathDirectionRule, tildaTagRules } from './rules.ts'
