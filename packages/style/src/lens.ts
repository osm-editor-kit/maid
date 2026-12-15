/**
 * Lenses: a named restyling of the map for one mapping theme or a quality check, e.g. "Surface"
 * colours every road by its `surface` tag. A lens is data, never code, so it can be imported and
 * exported as a file. This file is pure: it decides what a lens does to one feature. The renderer
 * (build.ts) writes the result onto the properties the layers already read, so no layer changes.
 */
import type { Tags } from './classes'

export type LensGeometry = 'line' | 'area' | 'point'

/**
 * What a tag must be for a rule to match: one value, one of several values, `true` for any value
 * (the tag is present) or `false` for a missing tag (the tag is absent).
 */
export type LensMatchValue = string | string[] | boolean

export type LensRule = {
  /** Every key must match. An empty object matches every feature. */
  match: Record<string, LensMatchValue>
  /** Stroke and outline colour as `#rgb`, `#rrggbb`, `rgb()` or `rgba()` */
  color?: string
  /** Stroke width in px, the same at every zoom level */
  width?: number
  /** Alpha of the feature: with `color` the alpha of that colour, else a factor on the feature's own alpha */
  opacity?: number
  /** Dash lengths in px, like CSS `stroke-dasharray` */
  dash?: number[]
  /**
   * The fill of an area, when it differs from `color`: a map-like fill with a darker outline (Maid Golf's green).
   * Areas only; an area that has no fill in the style still gets none.
   */
  fillColor?: string
  /** Alpha of the area fill, 0 to 1. Default: FILL_ALPHA (times `opacity`), close to iD's fills */
  fillOpacity?: number
  /** Text for the legend; without it the legend describes the match */
  label?: string
}

/**
 * A small sign on the lines that carry one of the tags, on top of the colour their rule gives them: something the colour
 * cannot say (the max speed lens: the limit also depends on the time). Only lines a rule matches get it.
 */
export type LensMark = {
  /** `clock`: a white disc with a dark clock face */
  icon: 'clock'
  /** One of these keys is enough */
  keys: string[]
  /** Text for the legend */
  label: string
}

/**
 * One row of a lens's legend: a text and a small picture of a line. The picture is drawn from data, so it can show what
 * a lens adds beside its colours: a dash, a white casing, two thin lines along it, a line at the edge of a road.
 */
export type LensLegendEntry = {
  label: string
  /** The line's colour; without it the row has no line (a row of text, or only a sign) */
  color?: string
  /** Line width in px (default 3) */
  width?: number
  dash?: number[]
  /** A white casing under the line */
  casing?: boolean
  /** Two thin lines in the line's colour along it (a path that runs along a road) */
  kerbs?: boolean
  /** A grey road drawn above the line: the line belongs to that road */
  road?: boolean
  /** A round blue traffic sign on the line */
  sign?: boolean
}

/**
 * A legend chosen for the lens, shown in the map style panel instead of the list of its rules: only what matters for
 * this style and is not clear by itself (for example the casings and side lines of the bicycle infrastructure, or the
 * colours of building types in a buildings style). Without it the panel lists the rules.
 */
export type LensLegend = {
  entries: LensLegendEntry[]
  /** A sentence under the entries */
  note?: string
}

/**
 * The part of the lens choice that a module reads to draw its look only while its lens is the active one:
 * `lensChoice` of the lenses module has this shape (the parking, bicycle, lanes, buildings and golf modules take it as
 * `options.lenses`).
 */
export type LensSource = {
  /** The id of the lens on the map, `null` for none (Maid standard) */
  getActiveId: () => string | null
  /** Calls the listener after any change of the lenses. Returns a function that stops it. */
  subscribe: (listener: () => void) => () => void
}

export type Lens = {
  id: string
  name: string
  description?: string
  legend?: LensLegend
  /** The first rule that matches a feature decides */
  rules: LensRule[]
  /** A sign on some of the lines the rules match, beside their colour */
  mark?: LensMark
  /** What happens to features no rule matches. Default `dim`. */
  rest?: 'dim' | 'normal' | 'hide'
  /**
   * Px the hover and selection halo of a line a rule matches reaches further out on each side, for a lens that draws
   * more beside the line (the bicycle lens: the road's sides). Undefined or 0: the line's own halo.
   */
  halo?: (tags: Tags) => number | undefined
  /** The geometries the lens applies to. Default: all of them. Other features are drawn as usual. */
  geometry?: LensGeometry[]
}

/** What a lens does to one feature. Undefined fields keep the feature's own style. */
export type LensStyle = {
  color?: string
  width?: number
  dash?: number[]
  opacity?: number
  fillColor?: string
  fillOpacity?: number
  /** `rest: 'hide'`: the feature is not drawn at all */
  hidden?: boolean
  /** Px the halo reaches further out on each side (Lens `halo`) */
  halo?: number
  /** The sign on the line (Lens `mark`) */
  mark?: LensMark['icon']
}

/** Alpha of features that no rule matches when `rest` is `dim` */
export const DIM_OPACITY = 0.25
/** Alpha of a rule colour used as an area fill, close to iD's own fills */
export const FILL_ALPHA = 0.3

/** True if every key of the match holds for the tags */
export function matchesTags(match: Record<string, LensMatchValue>, tags: Tags) {
  // for…in, not Object.entries: this runs for every rule of a lens on every feature, and a lens with many rules (Maid
  // Buildings: one per building type and number of dwellings) paid more for the arrays than for the comparisons
  for (const key in match) {
    const want = match[key]!
    const have = tags[key]
    if (want === true) {
      if (have === undefined) return false
    } else if (want === false) {
      if (have !== undefined) return false
    } else if (typeof want === 'string') {
      if (have !== want) return false
    } else if (have === undefined || !want.includes(have)) {
      return false
    }
  }
  return true
}

/**
 * What the lens does to a feature with these tags, or undefined when the feature is drawn as
 * usual (the lens does not cover its geometry, or no rule matches and `rest` is `normal`).
 */
export function lensStyle(lens: Lens, tags: Tags, geometry: LensGeometry): LensStyle | undefined {
  if (lens.geometry && !lens.geometry.includes(geometry)) return undefined
  for (const rule of lens.rules) {
    if (!matchesTags(rule.match, tags)) continue
    const style: LensStyle = {}
    if (rule.color !== undefined) style.color = rule.color
    if (rule.width !== undefined) style.width = rule.width
    if (rule.dash !== undefined) style.dash = rule.dash
    if (rule.opacity !== undefined) style.opacity = rule.opacity
    if (rule.fillColor !== undefined) style.fillColor = rule.fillColor
    if (rule.fillOpacity !== undefined) style.fillOpacity = rule.fillOpacity
    const halo = geometry === 'line' ? lens.halo?.(tags) : undefined
    if (halo) style.halo = halo
    if (geometry === 'line' && lens.mark?.keys.some((key) => tags[key] !== undefined))
      style.mark = lens.mark.icon
    return style
  }
  const rest = lens.rest ?? 'dim'
  if (rest === 'normal') return undefined
  if (rest === 'hide') return { hidden: true }
  return { opacity: DIM_OPACITY }
}

type RGBA = [number, number, number, number]

/** Reads `#rgb`, `#rrggbb`, `rgb()` and `rgba()`. Anything else is undefined. */
export function parseColour(value: string): RGBA | undefined {
  const text = value.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
  if (hex) {
    const digits = hex[1] ?? ''
    const full = digits.length === 3 ? digits.replace(/./g, (c) => c + c) : digits
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
      1,
    ]
  }
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
    text,
  )
  if (fn) {
    return [Number(fn[1]), Number(fn[2]), Number(fn[3]), fn[4] === undefined ? 1 : Number(fn[4])]
  }
  return undefined
}

function toRgba([r, g, b, a]: RGBA) {
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`
}

/** The colour with a new alpha. A colour that cannot be read is returned as it is. */
export function withAlpha(colour: string, alpha: number) {
  const rgba = parseColour(colour)
  if (!rgba) return colour
  return toRgba([rgba[0], rgba[1], rgba[2], alpha])
}

/** The colour with its alpha multiplied by `factor`. A colour that cannot be read is returned as it is. */
export function scaleAlpha(colour: string, factor: number) {
  const rgba = parseColour(colour)
  if (!rgba) return colour
  return toRgba([rgba[0], rgba[1], rgba[2], rgba[3] * factor])
}

/**
 * The stroke or outline colour a lens gives a feature that had `colour` (undefined if it had
 * none and the lens does not bring one).
 */
export function lensColour(style: LensStyle, colour: string | undefined) {
  if (style.color !== undefined) {
    return style.opacity === undefined ? style.color : withAlpha(style.color, style.opacity)
  }
  if (colour === undefined || style.opacity === undefined) return colour
  return scaleAlpha(colour, style.opacity)
}

/**
 * The fill of an area under a lens. A rule colour (`fillColor`, else `color`) fills at `fillOpacity`, else at
 * FILL_ALPHA like iD's fills; an area without a fill keeps none, so the lens never adds fills iD does not draw.
 */
export function lensFill(style: LensStyle, fill: string | undefined) {
  if (fill === undefined) return undefined
  const colour = style.fillColor ?? style.color
  if (colour !== undefined)
    return withAlpha(colour, style.fillOpacity ?? FILL_ALPHA * (style.opacity ?? 1))
  if (style.opacity === undefined) return fill
  return scaleAlpha(fill, style.opacity)
}

/** The words of a legend line: the style package has no texts of its own, so the caller passes them in its language */
export type MatchTexts = {
  isSet(key: string): string
  isMissing(key: string): string
  every(): string
}

const ENGLISH_MATCH_TEXTS: MatchTexts = {
  isSet: (key) => `${key} is set`,
  isMissing: (key) => `${key} is missing`,
  every: () => 'every feature',
}

/**
 * One line of text for a match, for the legend: `surface: asphalt, concrete`, `surface is missing`.
 * `texts` says "is set", "is missing" and "every feature" in the language of the page; English without them.
 */
export function describeMatch(
  match: Record<string, LensMatchValue>,
  texts: MatchTexts = ENGLISH_MATCH_TEXTS,
) {
  const parts = Object.entries(match).map(([key, value]) => {
    if (value === true) return texts.isSet(key)
    if (value === false) return texts.isMissing(key)
    if (typeof value === 'string') return `${key}: ${value}`
    return `${key}: ${value.join(', ')}`
  })
  return parts.length > 0 ? parts.join(', ') : texts.every()
}
