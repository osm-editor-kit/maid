import { CameraIcon } from '@heroicons/react/20/solid'
import { defineModule } from '@osm-editor-kit/maid-core'
import type { MapContentItem } from '@osm-editor-kit/maid-renderer'
import { lazyComponent, PANEL_FALLBACK, type TopBarPanel } from '@osm-editor-kit/maid-ui'
import {
  createStreetImageryConfig,
  registerProviderAdapters,
  setStreetImageryConfig,
  type Infra3dProject,
} from '@osm-editor-kit/street-imagery'
import { mapillaryAdapter } from '@osm-editor-kit/street-imagery/providers/mapillary'
import { mapillarySignsAdapter } from '@osm-editor-kit/street-imagery/providers/mapillary-signs'
import { panoramaxAdapter } from '@osm-editor-kit/street-imagery/providers/panoramax'
import { createElement, type ComponentType } from 'react'
import { STREET_IMAGES_FIELD_TYPE } from './image-keys.ts'
import { madeUpAdapters } from './made-up-photos.ts'
import { StreetImageryLayers } from './map.tsx'
import { m } from './messages.ts'
import { photosPalette } from './palette.ts'
import { PhotoUrlSync } from './shown.ts'
import { AUTOMATED, NO_MAP_PHOTOS, streetImageryActions } from './street-imagery-store.ts'
import { PhotosSwitch } from './switch.tsx'
import { PHOTO_PARAM_DECLARATIONS } from './url.ts'

export { hoverPhotoHit, MAP_ID, openPhotoHit } from './map.tsx'
export { photoAtPointer } from './photo-pick.ts'
export {
  IMAGERY_PROVIDER_IDS,
  PROVIDER_LABELS,
  activeProviders,
  type ImageryProviderId,
} from './state.ts'
export {
  STREET_IMAGES_FIELD_TYPE,
  IMAGE_KEYS,
  isImageKey,
  providerOfKey,
  idFromText,
  appendId,
  removeId,
  splitIds,
  joinIds,
  targetKey,
  planUse,
  type ImageProvider,
} from './image-keys.ts'
export {
  STREET_IMAGES_FIELD_ID,
  streetImageryPresetChanges,
  type StreetImagesPresetChanges,
} from './image-presets.ts'

/** A lazy component in the app's language for the viewer; the wrapper loads with it, not with this file */
async function inViewerLocale<Props extends object>(component: Promise<ComponentType<Props>>) {
  const [Component, { withViewerLocale }] = await Promise.all([
    component,
    import('./viewer-locale.tsx'),
  ])
  return { default: withViewerLocale(Component) }
}

// The panel, the viewer and the field are chunks of their own (with the photo viewers they use): they load when
// they are first shown, or in idle time after the first view (lazyComponent).
const PhotosPanel = lazyComponent(
  () => inViewerLocale(import('./panel.tsx').then((panel) => panel.PhotosPanel)),
  PANEL_FALLBACK,
)
const PhotoViewerBox = lazyComponent(() =>
  inViewerLocale(import('./viewer.tsx').then((viewer) => viewer.PhotoViewerBox)),
)
const PhotoRequests = lazyComponent(() =>
  import('./photo-requests.tsx').then((requests) => ({ default: requests.PhotoRequests })),
)
const StreetImagesField = lazyComponent(() =>
  inViewerLocale(import('./image-field.tsx').then((field) => field.StreetImagesField)),
)

/** The icon of the photos button in the top bar */
const PHOTOS_ICON = createElement(CameraIcon, { 'aria-hidden': true })

/** The query-key prefixes of the package's provider hooks (street-imagery-react, `useProviderPhotos` and the others) */
const PACKAGE_QUERY_PREFIXES = ['provider-photos', 'provider-sequences', 'provider-map-features']

export type StreetImageryOptions = {
  /**
   * Mapillary client token (`VITE_MAPILLARY_TOKEN` in apps/maid). Without one Mapillary is not
   * offered and nothing is ever requested from it. Panoramax needs no token.
   */
  mapillaryToken?: string
  /**
   * infra3D projects for the photos panel's "Open this place in" links, one link each, shown only inside the project's
   * `bbox`. infra3D needs an account; there is no infra3D link without a project here.
   */
  infra3dProjects?: Infra3dProject[]
}

/**
 * Street-level photos: the photos of the switched-on providers on the map, the photo open in the
 * viewer over the map, Mapillary's traffic signs, and the switches and filters in the top bar. Everything is off until a person switches a
 * provider on; in automated browsers no photo is requested, and the map shows only the made-up photos of a check.
 * It also brings the "Street-level images" field type (`streetImages`): its preset change is
 * `streetImageryPresetChanges`. The photos panel links to Mapillary, Panoramax and the infra3D projects of the
 * options, at the selected feature or the map's centre ("Open this place in").
 */
export function streetImagery(options: StreetImageryOptions = {}) {
  return defineModule({
    id: 'street-imagery',
    setup(api) {
      // the one trim of the token: the store and the helpers take it as stored (state.ts, image-actions.ts)
      const token = options.mapillaryToken?.trim() ?? ''
      // iD's four photo parameters (url.ts). The handles the module reads and writes are PHOTO_HANDLES, built from the
      // same declarations; the registry keeps the names taken and maps the iD links onto them.
      api.urlParam(PHOTO_PARAM_DECLARATIONS.type)
      api.urlParam(PHOTO_PARAM_DECLARATIONS.overlay)
      api.urlParam(PHOTO_PARAM_DECLARATIONS.dates)
      api.urlParam(PHOTO_PARAM_DECLARATIONS.photo)
      // the writer of the photo settings and the photo's URL; a component of the map's content, mounted from the start
      api.register('map.content', { id: 'street-imagery-url', component: PhotoUrlSync })
      // the package reads its configuration when it fetches (Panoramax needs it too) and when it builds the links of
      // "Open this place in"; setting it requests nothing
      setStreetImageryConfig(
        createStreetImageryConfig({
          mapillaryToken: token,
          infra3d: { projects: options.infra3dProjects ?? [] },
        }),
      )
      // made-up photos of a browser check in place of the services (made-up-photos.ts)
      registerProviderAdapters(madeUpAdapters())
      if (!NO_MAP_PHOTOS) {
        const layers: MapContentItem = { id: 'street-imagery', component: StreetImageryLayers }
        api.register('map.content', layers)
      }
      if (!AUTOMATED) {
        registerProviderAdapters(
          token ? [panoramaxAdapter, mapillaryAdapter, mapillarySignsAdapter] : [panoramaxAdapter],
        )
        streetImageryActions.setMapillaryToken(token)
        // The package names its provider queries by these prefixes, and keys them by the box and the
        // zoom. The box is snapped to tiles (snap.ts), so the same tiles are the same key, and a key
        // is asked once for the session: its data is not stale. A rename by the package would stop
        // this without an error (the photos would then be asked again on each move).
        for (const prefix of PACKAGE_QUERY_PREFIXES) {
          api.editor.queries.setQueryDefaults([prefix], { staleTime: Infinity })
        }
        // the viewer floats over the map (the package's box), not in the bottom dock: there the photo did not fit
        // its height, and the map took the scroll (Tobias, 2026-11-12)
        api.register('map.content', { id: 'street-imagery-viewer', component: PhotoViewerBox })
        // photos other fields ask for by id (maid-ui `showPhotoById`)
        api.register('map.content', { id: 'street-imagery-requests', component: PhotoRequests })
      }
      // the labels are read when shown (getters), in the app's language at that time
      const topBar: TopBarPanel = {
        id: 'street-imagery',
        get label() {
          return m.photos_label()
        },
        icon: PHOTOS_ICON,
        component: PhotosPanel,
        width: 'w-[26rem]',
        switch: PhotosSwitch,
      }
      api.register('topbar.panel', topBar)
      api.register('palette.source', photosPalette)
      // the field edits tags only: nothing of it is network or automation-sensitive
      api.register('inspector.field', {
        id: 'street-imagery-images',
        type: STREET_IMAGES_FIELD_TYPE,
        component: StreetImagesField,
      })
    },
  })
}
