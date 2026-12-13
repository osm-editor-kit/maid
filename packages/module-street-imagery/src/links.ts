import {
  providerExternalLink,
  type NormalizedPhoto,
  type PhotoView,
} from '@osm-editor-kit/street-imagery'
import { m } from './messages.ts'
import { PROVIDER_LABELS, type ImageryProviderId } from './state.ts'

/**
 * The page of a photo on its provider's own site (Mapillary's viewer, Panoramax's viewer). A link
 * the person opens in a new tab: the module requests nothing from it. The label names the site.
 * With the viewer's `view` (where a 360° photo is turned and zoomed) the site opens looking the same way.
 */
export function photoPageLink(
  photo: NormalizedPhoto,
  view?: PhotoView | null,
): { href: string; label: string } {
  const name = PROVIDER_LABELS[photo.providerId as ImageryProviderId] ?? photo.providerId
  return { href: providerExternalLink(photo, view), label: m.link_open_on({ site: name }) }
}

/**
 * The page of a photo's sequence at its provider, or null when the provider has none that we know of. Mapillary's
 * site has no documented address for a whole sequence (its viewer opens photos by `pKey`), and Panoramax's viewer is
 * not linked by sequence here yet; both are null until such an address is confirmed.
 */
export function sequencePageLink(_photo: NormalizedPhoto): string | null {
  return null
}
