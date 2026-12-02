import { m } from '@osm-editor-kit/maid-i18n'
import type { AppBrand } from './shell'

/** The detail line of each app of this repository, by `AppConfig.id` (the texts are in packages/i18n) */
const DETAILS: Readonly<Record<string, (() => string) | undefined>> = {
  maid: () => m.brand_detail_maid(),
  'maid-bicycle': () => m.brand_detail_bicycle(),
  'maid-buildings': () => m.brand_detail_buildings(),
  'maid-climbing': () => m.brand_detail_climbing(),
  'maid-golf': () => m.brand_detail_golf(),
  'maid-indoor': () => m.brand_detail_indoor(),
  'maid-lanes': () => m.brand_detail_lanes(),
  'maid-maproulette': () => m.brand_detail_maproulette(),
  'maid-parking': () => m.brand_detail_parking(),
}

/**
 * The app's brand with the detail line in the language of the page. An app's config is a module-level object read
 * before the language is set, so the detail is a getter: it is made when the top bar draws it. The apps of this
 * repository have their line in packages/i18n (by `id`); an app that is not one of them keeps the `detail` it gives.
 * `name` is a name and is never translated.
 */
export function localizedBrand(id: string, brand: AppBrand): AppBrand {
  return {
    ...brand,
    get detail() {
      return DETAILS[id]?.() ?? brand.detail
    },
  }
}
