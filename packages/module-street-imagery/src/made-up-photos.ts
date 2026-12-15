/**
 * Made-up photos for the browser checks (tools/bench/photos-check.ts). An automated browser gets no photos of a service
 * (AGENTS.md, core rule 1); a check that needs some puts its own into the page before it loads, and the module draws
 * them as Panoramax photos, and its signs as Mapillary's. They are read from the page: nothing is requested, and the viewer stays off. A person's
 * browser never reads them.
 */
import { isAutomated } from '@osm-editor-kit/maid-core'
import type {
  NormalizedMapFeature,
  NormalizedPhoto,
  ProviderAdapter,
} from '@osm-editor-kit/street-imagery'
import { SIGNS_ID } from './state.ts'

declare global {
  interface Window {
    /** Set by a browser check before the page loads (Playwright's `addInitScript`) */
    __madeUpPhotos?: NormalizedPhoto[]
    /** Traffic signs, the same way. Their icons are not loaded: the check adds its own images. */
    __madeUpSigns?: NormalizedMapFeature[]
  }
}

/** Stand in for the services' adapters while a check brings its own photos or signs; none otherwise */
export function madeUpAdapters(): ProviderAdapter[] {
  if (!isAutomated()) return []
  const { __madeUpPhotos: photos, __madeUpSigns: signs } = window
  const adapters: ProviderAdapter[] = []
  if (photos) adapters.push({ id: 'panoramax', fetchPhotos: () => Promise.resolve(photos) })
  if (signs) adapters.push({ id: SIGNS_ID, fetchMapFeatures: () => Promise.resolve(signs) })
  return adapters
}
