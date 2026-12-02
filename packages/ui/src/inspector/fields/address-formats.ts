// Ported from iD data/address_formats.json (ISC, © iD contributors), at commit 0194f3926; the hk and mo layouts
// from commit 2fc990a94 (territory-aware address hints).
// The placeholders are id-tagging-schema's strings for fields.address (ISC, © iD contributors), in packages/i18n.
import { m } from '@osm-editor-kit/maid-i18n'

/**
 * One layout of the address field. `format` is the rows of input names; `street+place` is one
 * input that holds a street or a place. `widths` replaces the default widths when given.
 * `countryCodes` is absent for the default layout.
 */
export type AddressFormat = {
  countryCodes?: readonly string[]
  format: readonly (readonly string[])[]
  widths?: Readonly<Record<string, number>>
}

/** The layouts in iD's order: the default first, then one per country group (lower-case ISO codes). */
export const ADDRESS_FORMATS: readonly AddressFormat[] = [
  {
    format: [
      ['housenumber', 'street+place'],
      ['city', 'postcode'],
    ],
  },
  {
    countryCodes: ['au'],
    format: [
      ['unit', 'housenumber', 'street'],
      ['suburb', 'state', 'postcode'],
    ],
  },
  {
    countryCodes: ['id'],
    format: [
      ['unit', 'housename'],
      ['street', 'housenumber', 'neighbourhood'],
      ['subdistrict', 'district'],
      ['city', 'province', 'postcode'],
    ],
  },
  {
    countryCodes: ['gb'],
    format: [['housename'], ['housenumber', 'street+place'], ['city', 'postcode']],
  },
  {
    countryCodes: ['ie'],
    format: [['housename'], ['housenumber', 'street+place'], ['city'], ['postcode']],
  },
  {
    countryCodes: ['at', 'bg', 'ch', 'de', 'si', 'pl', 'lt'],
    format: [
      ['street+place', 'housenumber'],
      ['postcode', 'city'],
    ],
  },
  {
    countryCodes: ['ad', 'ba', 'be', 'dk', 'es', 'gr', 'hr', 'it', 'pt', 'se', 'sm', 'va'],
    format: [
      ['street+place', 'housenumber', 'unit'],
      ['postcode', 'city'],
    ],
  },
  {
    countryCodes: ['fi', 'is', 'li', 'nl', 'no'],
    format: [
      ['street', 'housenumber', 'unit'],
      ['postcode', 'city'],
    ],
  },
  {
    countryCodes: ['fr', 'lu'],
    format: [
      ['housenumber', 'street+place'],
      ['postcode', 'city'],
    ],
  },
  {
    countryCodes: ['hk'],
    format: [
      ['door', 'floor'],
      ['unit', 'housename'],
      ['housenumber', 'street+place'],
    ],
  },
  {
    countryCodes: ['ma'],
    format: [['housename'], ['housenumber', 'street+place'], ['postcode', 'city']],
  },
  {
    countryCodes: ['md'],
    format: [
      ['street', 'housenumber', 'floor', 'unit'],
      ['postcode', 'city'],
      ['subdistrict', 'district'],
    ],
  },
  {
    countryCodes: ['mo'],
    format: [['street', 'housenumber', 'unit'], ['floor']],
  },
  {
    countryCodes: ['nz'],
    format: [['housenumber', 'street'], ['suburb'], ['city', 'postcode']],
  },
  {
    countryCodes: ['br'],
    format: [['street+place'], ['housenumber', 'suburb'], ['city', 'postcode']],
  },
  {
    countryCodes: ['vn'],
    format: [
      ['housenumber', 'street'],
      ['subdistrict'],
      ['district'],
      ['city'],
      ['province', 'postcode'],
    ],
  },
  {
    countryCodes: ['ca'],
    format: [
      ['housenumber', 'street', 'unit'],
      ['city', 'province', 'postcode'],
    ],
  },
  {
    countryCodes: ['us'],
    format: [
      ['housenumber', 'street', 'unit'],
      ['city', 'state', 'postcode'],
    ],
  },
  {
    countryCodes: ['tw'],
    format: [['postcode', 'city', 'district'], ['street+place'], ['housenumber', 'floor', 'unit']],
  },
  {
    countryCodes: ['jp'],
    format: [
      ['postcode', 'province', 'county'],
      ['city', 'suburb'],
      ['quarter', 'neighbourhood'],
      ['block_number', 'housenumber'],
    ],
    widths: {
      postcode: 0.3,
      province: 0.35,
      county: 0.35,
      city: 0.65,
      suburb: 0.35,
      quarter: 0.5,
      neighbourhood: 0.5,
      block_number: 0.5,
      housenumber: 0.5,
    },
  },
  {
    countryCodes: ['kr'],
    format: [
      ['province', 'city'],
      ['district', 'town', 'subdistrict'],
      ['street', 'housenumber', 'unit'],
      ['postcode'],
    ],
  },
  {
    countryCodes: ['tr'],
    format: [['neighbourhood'], ['street+place', 'housenumber'], ['postcode', 'district', 'city']],
  },
  {
    countryCodes: ['ua'],
    format: [['housenumber', 'postcode'], ['street+place']],
  },
  {
    countryCodes: ['cn'],
    format: [
      ['postcode', 'province'],
      ['city', 'district'],
      ['street', 'housenumber'],
    ],
    widths: {
      postcode: 0.3,
      province: 0.7,
      city: 0.5,
      district: 0.5,
      street: 0.7,
      housenumber: 0.3,
    },
  },
  {
    countryCodes: ['bo'],
    format: [['housename'], ['street', 'housenumber'], ['neighbourhood', 'city']],
    widths: {
      housename: 1,
      street: 0.7,
      housenumber: 0.3,
      neighbourhood: 0.5,
      city: 0.5,
    },
  },
  {
    countryCodes: ['pe'],
    format: [['street', 'housenumber'], ['neighbourhood'], ['city', 'state', 'postcode']],
    widths: {
      street: 0.7,
      housenumber: 0.3,
      city: 0.4,
      state: 0.4,
      postcode: 0.2,
    },
  },
  {
    countryCodes: ['mx'],
    format: [['street', 'housenumber'], ['neighbourhood'], ['postcode', 'city', 'state']],
  },
  {
    countryCodes: ['lv'],
    format: [
      ['street', 'housenumber'],
      ['housename', 'subdistrict'],
      ['district', 'city', 'postcode'],
    ],
    widths: {
      street: 0.7,
      housenumber: 0.3,
      housename: 0.4,
      subdistrict: 0.6,
      district: 0.4,
      city: 0.4,
      postcode: 0.2,
    },
  },
  {
    countryCodes: ['in'],
    format: [['housenumber', 'street'], ['city', 'postcode'], ['district']],
  },
  {
    countryCodes: ['ru'],
    format: [
      ['housenumber', 'street+place'],
      ['city', 'postcode'],
    ],
  },
  {
    countryCodes: ['cz', 'sk'],
    format: [
      ['street', 'housenumber'],
      ['postcode', 'city'],
    ],
  },
  {
    countryCodes: ['ph'],
    format: [
      ['unit', 'housename', 'housenumber', 'street'],
      ['neighbourhood', 'district', 'city'],
      ['postcode', 'province'],
    ],
  },
  {
    countryCodes: ['hu'],
    format: [
      ['postcode', 'city'],
      ['street', 'housenumber'],
    ],
  },
  {
    countryCodes: ['th'],
    format: [
      ['housenumber', 'place'],
      ['street'],
      ['subdistrict', 'district'],
      ['province', 'postcode'],
    ],
  },
]

/**
 * The input placeholders by name; `name!cc` is the variant for a country (iD's placeholders.<key>!<cc>). Getters, so a
 * text is read when it is looked up, in the language of the page (the texts are in packages/i18n, from the tagging schema).
 */
export const ADDRESS_PLACEHOLDERS: Readonly<Record<string, string>> = {
  get block_number() {
    return m.ui_address_placeholder_block_number()
  },
  get 'block_number!jp'() {
    return m.ui_address_placeholder_block_number_jp()
  },
  get city() {
    return m.ui_address_placeholder_city()
  },
  get 'city!cn'() {
    return m.ui_address_placeholder_city_cn()
  },
  get 'city!jp'() {
    return m.ui_address_placeholder_city_jp()
  },
  get 'city!vn'() {
    return m.ui_address_placeholder_city_vn()
  },
  get conscriptionnumber() {
    return m.ui_address_placeholder_conscriptionnumber()
  },
  get country() {
    return m.ui_address_placeholder_country()
  },
  get county() {
    return m.ui_address_placeholder_county()
  },
  get 'county!jp'() {
    return m.ui_address_placeholder_county_jp()
  },
  get district() {
    return m.ui_address_placeholder_district()
  },
  get 'district!cn'() {
    return m.ui_address_placeholder_district_cn()
  },
  get 'district!vn'() {
    return m.ui_address_placeholder_district_vn()
  },
  get door() {
    return m.ui_address_placeholder_door()
  },
  get floor() {
    return m.ui_address_placeholder_floor()
  },
  get hamlet() {
    return m.ui_address_placeholder_hamlet()
  },
  get housename() {
    return m.ui_address_placeholder_housename()
  },
  get housenumber() {
    return m.ui_address_placeholder_housenumber()
  },
  get 'housenumber!jp'() {
    return m.ui_address_placeholder_housenumber_jp()
  },
  get neighbourhood() {
    return m.ui_address_placeholder_neighbourhood()
  },
  get 'neighbourhood!jp'() {
    return m.ui_address_placeholder_neighbourhood_jp()
  },
  get place() {
    return m.ui_address_placeholder_place()
  },
  get postcode() {
    return m.ui_address_placeholder_postcode()
  },
  get province() {
    return m.ui_address_placeholder_province()
  },
  get 'province!cn'() {
    return m.ui_address_placeholder_province_cn()
  },
  get 'province!jp'() {
    return m.ui_address_placeholder_province_jp()
  },
  get quarter() {
    return m.ui_address_placeholder_quarter()
  },
  get 'quarter!jp'() {
    return m.ui_address_placeholder_quarter_jp()
  },
  get state() {
    return m.ui_address_placeholder_state()
  },
  get street() {
    return m.ui_address_placeholder_street()
  },
  get subdistrict() {
    return m.ui_address_placeholder_subdistrict()
  },
  get 'subdistrict!vn'() {
    return m.ui_address_placeholder_subdistrict_vn()
  },
  get suburb() {
    return m.ui_address_placeholder_suburb()
  },
  get 'suburb!jp'() {
    return m.ui_address_placeholder_suburb_jp()
  },
  get town() {
    return m.ui_address_placeholder_town()
  },
  get unit() {
    return m.ui_address_placeholder_unit()
  },
}
