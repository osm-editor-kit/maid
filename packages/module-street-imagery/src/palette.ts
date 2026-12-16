import { CameraIcon } from '@heroicons/react/20/solid'
import type { PaletteEntry, PaletteSource } from '@osm-editor-kit/maid-ui'
import { createElement } from 'react'
import { m } from './messages.ts'
import {
  IMAGERY_PROVIDER_IDS,
  PHOTO_KINDS,
  PROVIDER_LABELS,
  providerAvailable,
  SIGNS_ID,
  toggleProvider,
  type OverlayId,
  type PhotoKind,
} from './state.ts'
import { getStreetImagery, onPhotoSettings, type PhotoSettings } from './street-imagery-store.ts'

type Options = { locale: 'en' }

function kindLabel(kind: PhotoKind, options?: Options) {
  if (kind === 'all') return m.palette_kind_all({}, options)
  return kind === 'flat' ? m.palette_kind_flat({}, options) : m.palette_kind_pano({}, options)
}

/** The photos in the command palette: a switch per layer of the photos panel, and which kind of photos */
export function photoEntries(settings: PhotoSettings | null, token: string): PaletteEntry[] {
  if (settings === null) return []
  const { kind, providers } = settings
  const group = { id: 'street-imagery', label: m.photos_label() }
  const icon = createElement(CameraIcon)
  const layer = (id: OverlayId, label: string, english: string, available: boolean) => ({
    id: `street-imagery:${id}`,
    group,
    label,
    keywords: [english, m.photos_label()],
    icon,
    on: providers.includes(id),
    switch: true,
    reason: available ? undefined : m.panel_mapillary_no_token(),
    run: () => settings.chooseProviders(toggleProvider(providers, id, !providers.includes(id))),
  })
  const photosOn = IMAGERY_PROVIDER_IDS.some(
    (id) => providers.includes(id) && providerAvailable(id, token),
  )
  return [
    ...IMAGERY_PROVIDER_IDS.map((id) => {
      const provider = PROVIDER_LABELS[id]
      const english = m.palette_photos({ provider }, { locale: 'en' })
      return layer(id, m.palette_photos({ provider }), english, providerAvailable(id, token))
    }),
    layer(
      SIGNS_ID,
      m.palette_signs(),
      m.palette_signs({}, { locale: 'en' }),
      providerAvailable('mapillary', token),
    ),
    ...PHOTO_KINDS.map((each) => ({
      id: `street-imagery:kind:${each}`,
      group,
      label: kindLabel(each),
      keywords: [kindLabel(each, { locale: 'en' }), 'panorama', ...Object.values(PROVIDER_LABELS)],
      icon,
      on: kind === each,
      reason: photosOn ? undefined : m.palette_photos_off(),
      searchOnly: true,
      stays: true,
      run: () => settings.chooseKind(each),
    })),
  ]
}

export const photosPalette: PaletteSource = {
  id: 'street-imagery',
  subscribe: onPhotoSettings,
  entries: () => {
    const { settings, mapillaryToken } = getStreetImagery()
    return photoEntries(settings, mapillaryToken)
  },
}
