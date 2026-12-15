/**
 * Made-up photos for the browser checks (tools/bench/photos-check.ts). An automated browser gets no photos of a service
 * (AGENTS.md, core rule 1); a check that needs some puts its own into the page before it loads, and the module draws
 * them as Panoramax photos. They are read from the page: nothing is requested, and the viewer stays off. A person's
 * browser never reads them.
 */
import { isAutomated } from '@osm-editor-kit/maid-core'
import type { NormalizedPhoto, ProviderAdapter } from '@osm-editor-kit/street-imagery'

declare global {
  interface Window {
    /** Set by a browser check before the page loads (Playwright's `addInitScript`) */
    __madeUpPhotos?: NormalizedPhoto[]
  }
}

/** The check's photos, or null: no automated browser, or a check without photos */
function madeUpPhotos(): NormalizedPhoto[] | null {
  return isAutomated() ? (window.__madeUpPhotos ?? null) : null
}

/** Stands in for the Panoramax adapter while a check brings its own photos; null otherwise */
export function madeUpAdapter(): ProviderAdapter | null {
  const photos = madeUpPhotos()
  return photos && { id: 'panoramax', fetchPhotos: () => Promise.resolve(photos) }
}
