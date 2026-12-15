/**
 * Which profile the TILDA checklist asks with. A profile decides which attributes are required, not how a thing is
 * mapped (Tobias, 2026-12-15). The default is `tilda-geo` (what TILDA itself reads, for all of Germany); the mapping
 * campaign in Berlin gets a link with `tilda_profile=radnetz-berlin`.
 *
 * The URL (`tilda_profile`) is the live value. Unlike the lens, a link with a profile is remembered: whoever opens the
 * campaign link keeps the Berlin profile from then on, without the parameter (Tobias, 2026-12-15). The default profile
 * stays out of the URL, so a link of someone with the default does not switch a campaign mapper back.
 *
 * Pure: no React. The store is in profile-store.ts, the URL sync in profile-sync.ts.
 */
import type { UrlParser } from '@osm-editor-kit/maid-core'
import type { RequirementsProfile } from '@tilda-geo/bicycle-infrastructure-tagging'
import { radnetzBerlin } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/radnetz-berlin'
import { tildaGeo } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/tilda-geo'

/** The query parameter */
export const PROFILE_PARAM = 'tilda_profile'

/** The profiles the switch offers, the default first. A profile the app passes is added when its id is new. */
export const BUILT_IN_PROFILES: readonly RequirementsProfile[] = [tildaGeo, radnetzBerlin]

/**
 * `tilda_profile`: the id of one of `profiles`. An empty value or an unknown id (a typo, another app's own profile) is
 * no opinion: the link is not remembered and does not replace the profile a mapper chose (review, 2026-12-15).
 */
export function parseAsProfile(profiles: readonly RequirementsProfile[]): UrlParser<string> {
  return {
    parse: (value) => (profiles.some((profile) => profile.id === value) ? value : null),
    serialize: (value) => value,
    eq: (a, b) => a === b,
  }
}

/** The profile id to use: the id when it is one of `profiles`, else the default */
export function resolveProfile(
  id: string,
  profiles: readonly RequirementsProfile[],
  defaultId: string,
): string {
  return profiles.some((profile) => profile.id === id) ? id : defaultId
}

/**
 * A profile with the mapping rules that hold in every profile. On a segregated foot and cycle path the width and the
 * colour of the cycleway part are `cycleway:width` and `cycleway:surface:colour`: that follows from the infrastructure,
 * not from the dataset (Tobias, 2026-12-15), and TILDA reads them (its processing takes `cycleway:width` over `width`
 * there). The package's `tilda-geo` profile turns that off with `partWidths: false`; Maid turns it on again until the
 * package drops the option (docs/upstream/tilda-profiles-requirements-only.md).
 */
export function withMappingRules(profile: RequirementsProfile): RequirementsProfile {
  return profile.partWidths === false ? { ...profile, partWidths: true } : profile
}

/** The profiles of the switch: the built-in ones, and the app's default when it is another one (it comes first) */
export function profileList(defaultProfile: RequirementsProfile): readonly RequirementsProfile[] {
  const others = BUILT_IN_PROFILES.filter((profile) => profile.id !== defaultProfile.id)
  return [defaultProfile, ...others].map(withMappingRules)
}
