// The texts that come from @tilda-geo/bicycle-infrastructure-tagging (German and English): attribute names, notes,
// reminders, kinds and options of "Change to", reasons of a plan. French and Spanish get the English ones. Category
// names: German from the package (as tilda-geo shows them), the other languages from the module's messages.
import { getLocale } from '@osm-editor-kit/maid-i18n'
import { TILDA_LABELS, categoryLabel } from '@tilda-geo/bicycle-infrastructure-tagging'
import { m } from './messages.ts'

/** The language of the package's texts: German, or English for every other language */
export function packageLanguage(): 'de' | 'en' {
  return getLocale().startsWith('de') ? 'de' : 'en'
}

/** The name of a TILDA category, or "No category" */
export function categoryName(category: string | undefined) {
  if (!category) return m.tilda_no_category()
  const german = packageLanguage() === 'de' ? categoryLabel(category, TILDA_LABELS.de) : undefined
  if (german) return german
  const message = (m as unknown as Record<string, (() => string) | undefined>)[
    `tilda_category_${category}`
  ]
  return message ? message() : category
}

/**
 * The name of an incomplete category without its note in brackets (`Radweg (Straßenbegleitend oder selbstständig
 * geführt; Kategorisierung unklar)` → `Radweg`), where the open question that follows says what is still unclear
 */
export function shortCategoryName(category: string) {
  return categoryName(category).replace(/\s*\([^()]*\)$/, '')
}

/** Category labels for the texts of a plan: German as TILDA shows them; English uses the ids */
export function planTextOptions() {
  return packageLanguage() === 'de' ? { categoryLabels: TILDA_LABELS.de } : {}
}

/** A value as TILDA names it (`oneway=implicit_yes` → „Eine Richtung (abgeleitet)“); German only */
export function tildaValueLabel(attributeId: string, value: string | undefined) {
  if (value === undefined || packageLanguage() !== 'de') return value
  const labels: Record<string, string> = TILDA_LABELS.de
  const label = labels[`${attributeId}=${value}`]
  return label ? `„${label}“` : value
}

/** OSM numbers take a decimal point: a typed `2,5` in a width key becomes `2.5` */
export function normalizeWidthInput(key: string, value: string) {
  const isWidth = !/^(source|note|check_date):/.test(key) && /(^|:)width(:|$)/.test(key)
  return isWidth ? value.replace(/(\d),(\d)/g, '$1.$2') : value
}

type Message = (values?: Record<string, string>) => string
const messages = m as unknown as Record<string, Message | undefined>

/** The text of an open question, by the key it asks for (`tilda_q_segregated`); a generic one for any other key */
export function questionText(key: string) {
  return messages[`tilda_q_${key}`]?.() ?? m.tilda_q_other({ key })
}

/** The words of an answer (`Ja, getrennt` for `segregated=yes`, the sign's name for `traffic_sign=DE:241`), else the value */
export function answerText(key: string, value: string) {
  const id = key === 'traffic_sign' ? value.replace(/^DE:/, '') : value
  return messages[`tilda_q_${key}_${id}`]?.() ?? value
}

/** The picture of a `traffic_sign` answer: the sign file to show (`241` has only its two variants, `241-30` stands for both) */
export function answerSignPart(key: string, value: string) {
  if (key !== 'traffic_sign' || !value.startsWith('DE:')) return undefined
  const part = value.slice(3)
  return part === '241' ? '241-30' : part
}

/**
 * The header of the checklist: what the attributes are needed for. The Radnetz profile names its dataset; any other
 * (the default `tilda-geo`) asks only for what TILDA itself reads.
 */
export function requiredHeader(profileId: string, category?: string) {
  const radnetz = profileId === 'radnetz-berlin'
  if (category === undefined) return radnetz ? m.tilda_required() : m.tilda_required_tilda()
  return radnetz ? m.tilda_required_for({ category }) : m.tilda_required_for_tilda({ category })
}

/** The name of a profile in the switch; an app's own profile shows its id */
export function profileName(id: string) {
  if (id === 'tilda-geo') return m.tilda_profile_tilda_geo()
  if (id === 'radnetz-berlin') return m.tilda_profile_radnetz_berlin()
  return id
}

/** One line on what a profile asks for, or undefined for an app's own profile */
export function profileHint(id: string) {
  if (id === 'tilda-geo') return m.tilda_profile_tilda_geo_hint()
  if (id === 'radnetz-berlin') return m.tilda_profile_radnetz_berlin_hint()
  return undefined
}
