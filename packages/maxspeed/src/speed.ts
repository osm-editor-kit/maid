/**
 * One speed value of a maxspeed key: `30`, `50 mph`, `none`, `walk`. Pure.
 *
 * The wiki (docs/research/maxspeed-tagging-wiki.md, section 1): a plain number is km/h; another unit follows after a
 * space (`30 mph`); `none` is no fixed limit; `walk` is walking pace. Country values (`DE:zone30`) belong in
 * `maxspeed:type` or `source:maxspeed`, not in `maxspeed`.
 */

export type SpeedKind = 'number' | 'none' | 'walk' | 'country' | 'unknown' | 'empty'

/** km/h of walking pace, as TILDA counts it (maxspeed_values.lua) */
export const WALK_KMH = 7

// a comma is no decimal point: `30,50` may as well be two speeds, it stays as written
const NUMBER = /^(\d+(?:\.\d+)?)\s*(km\/h|kmh|kph|km|mph|knots|kn)?$/i
const COUNTRY = /^[A-Z]{2}:[a-z_:0-9]+$/

/** The value written as OSM wants it: `30 km/h` → `30`, `30mph` → `30 mph`, `None` → `none`. Unknown text is trimmed only. */
export function normalizeSpeed(text: string): string {
  const value = text.trim()
  const lower = value.toLowerCase()
  if (lower === 'none' || lower === 'walk') return lower
  const match = NUMBER.exec(value)
  if (!match) return value
  const number = match[1]!
  const unit = match[2]?.toLowerCase()
  if (unit === 'mph') return `${number} mph`
  if (unit === 'knots' || unit === 'kn') return `${number} knots`
  return number
}

export function speedKind(text: string | undefined): SpeedKind {
  if (text === undefined || text.trim() === '') return 'empty'
  const value = normalizeSpeed(text)
  if (value === 'none') return 'none'
  if (value === 'walk') return 'walk'
  if (/^\d+(?:\.\d+)?(?: mph| knots)?$/.test(value)) return 'number'
  if (COUNTRY.test(value)) return 'country'
  return 'unknown'
}

/** The speed in km/h for comparing and drawing: `none` is Infinity; undefined when not a speed */
export function speedKmh(text: string | undefined): number | undefined {
  if (text === undefined) return undefined
  const value = normalizeSpeed(text)
  if (value === 'none') return Number.POSITIVE_INFINITY
  if (value === 'walk') return WALK_KMH
  const match = /^(\d+(?:\.\d+)?)(?: (mph|knots))?$/.exec(value)
  if (!match) return undefined
  const number = Number(match[1])
  if (match[2] === 'mph') return number * 1.609
  if (match[2] === 'knots') return number * 1.852
  return number
}
