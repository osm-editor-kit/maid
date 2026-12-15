/**
 * The URL parameter of the data layers module, `data`: the layers a link shows, each an address with the options the
 * panel has. The form follows docs/architecture/08-url-state.md (comma lists, `name:value`, no JSON):
 *
 *     data=https://…/bike.geojson
 *     data=https://…/mask.pmtiles;name:Mask;color:ff26d4,https://…/net.pmtiles;name:Network;filter:class=main|side
 *
 * - Layers are separated by `,`, the options of a layer by `;`. A `,` only starts a layer when an address follows, and a
 *   `;` only starts an option when `word:` follows, so an address with these characters is read as it is.
 * - `~` keeps the next `,`, `;` or `~` as text. Not percent escapes: the URL is decoded once before it gets here, so they
 *   would be gone.
 * - An option this version does not know is left out, so that a newer link still shows its layers.
 * - Options: `name`, `color` (hex without `#`), `filter` (filter.ts), `kind` (only when the address does not tell it),
 *   `layers` (the source layers of vector tiles, `roads|water`) and `hidden:yes` (listed, but switched off).
 *
 * Its iD name is `gpx`, the address of one file; KML is not read. The alias `data_layers` is a fork's (`fromIdData`).
 *
 * Pure: no React, no network. The parser has the shape of core's `UrlParser`.
 */
import type { UrlParser } from '@osm-editor-kit/maid-core'
import {
  checkLayerUrl,
  colorSchema,
  DATA_LAYER_KINDS,
  guessKind,
  type DataLayerConfig,
  type DataLayerKind,
} from './config.ts'
import { filterText, parseFilterText, type DataLayerFilter } from './filter.ts'
import { m } from './messages.ts'

/** A layer as a link names it. What is not given has its default: the file's name, a free colour, every feature. */
export type LinkedLayer = {
  url: string
  kind: DataLayerKind
  name?: string
  color?: string
  filter?: DataLayerFilter
  sourceLayers?: string[]
  hidden?: boolean
}

/** What follows a `,` that starts a layer, and a `;` that starts an option */
const LAYER_AFTER = /^\s*(?:https?:\/\/|\/(?!\/))/i
const OPTION_AFTER = /^[a-z_]+:/

/** Splits at the separators that have `after` behind them. A character after `~` never separates. */
function splitAt(text: string, separator: ',' | ';', after: RegExp): string[] {
  const parts: string[] = []
  let start = 0
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '~' && /[~,;]/.test(text[index + 1] ?? '')) index++
    else if (text[index] === separator && after.test(text.slice(index + 1))) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  return [...parts, text.slice(start)]
}

const unescape = (text: string) => text.replace(/~([~,;])/g, '$1')
const escapeValue = (text: string) => text.replace(/[~,;]/g, '~$&')

/** An address: only what would be read as an escape, a layer or an option is escaped, so it stays readable */
function escapeAddress(url: string): string {
  return url
    .replace(/~(?=[~,;]|$)/g, '~~')
    .replace(/[,;]/g, (char, index: number, text: string) =>
      (char === ',' ? LAYER_AFTER : OPTION_AFTER).test(text.slice(index + 1)) ? `~${char}` : char,
    )
}

/** One layer of the list, or null when its address cannot be used (another scheme, KML, vector tiles without names) */
function parseLayer(text: string): LinkedLayer | null {
  const [address = '', ...pairs] = splitAt(text, ';', OPTION_AFTER)
  const url = unescape(address).trim()
  if (url === '') return null
  const options = new Map(
    pairs.map((pair) => {
      const colon = pair.indexOf(':')
      return [pair.slice(0, colon), unescape(pair.slice(colon + 1)).trim()]
    }),
  )
  const kind = DATA_LAYER_KINDS.find((name) => name === options.get('kind')) ?? guessKind(url)
  if (checkLayerUrl(url, kind) !== undefined) return null
  const layer: LinkedLayer = { url, kind }
  const name = options.get('name')
  if (name) layer.name = name
  const color = colorSchema.safeParse(`#${options.get('color')}`)
  if (color.success) layer.color = color.data
  const filter = parseFilterText(options.get('filter') ?? '')
  if (filter) layer.filter = filter
  const sourceLayers = (options.get('layers') ?? '').split('|').filter((part) => part.trim() !== '')
  if (sourceLayers.length > 0 && (kind === 'vector' || kind === 'pmtiles'))
    layer.sourceLayers = sourceLayers
  if (kind === 'vector' && layer.sourceLayers === undefined) return null
  if (options.get('hidden') === 'yes') layer.hidden = true
  return layer
}

function serializeLayer(layer: LinkedLayer): string {
  let text = escapeAddress(layer.url)
  const add = (name: string, value: string) => {
    text += `;${name}:${escapeValue(value)}`
  }
  if (layer.kind !== guessKind(layer.url)) add('kind', layer.kind)
  if (layer.name) add('name', layer.name)
  if (layer.color) add('color', layer.color.replace(/^#/, ''))
  if (layer.filter) add('filter', filterText(layer.filter))
  if (layer.sourceLayers) add('layers', layer.sourceLayers.join('|'))
  if (layer.hidden) add('hidden', 'yes')
  return text
}

function serializeLayers(layers: readonly LinkedLayer[]): string {
  return layers.map(serializeLayer).join(',')
}

/** `data`: the layers of the link. One that cannot be used is left out; none at all is no opinion (null). */
export const parseAsDataLinks: UrlParser<LinkedLayer[]> = {
  parse(value) {
    const layers = new Map<string, LinkedLayer>()
    for (const part of splitAt(value, ',', LAYER_AFTER)) {
      const layer = parseLayer(part)
      if (layer && !layers.has(linkedLayerId(layer))) layers.set(linkedLayerId(layer), layer)
    }
    return layers.size > 0 ? [...layers.values()] : null
  },
  serialize: serializeLayers,
  eq: (a, b) => serializeLayers(a) === serializeLayers(b),
}

/** `#fd0`, `#ffdd00` and `#ffdd00cc` without the `#`, as six digits. The fork takes all of them. */
function sixDigits(hex: string): string | undefined {
  if (/^[0-9a-f]{3,4}$/i.test(hex)) return hex.slice(0, 3).replace(/./g, '$&$&')
  return /^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex) ? hex.slice(0, 6) : undefined
}

/** The name of the fork's parameter, see `fromIdData` */
export const FORK_DATA_LAYERS = 'data_layers'

/**
 * The value of iD's `gpx` (one address), or of `data_layers`; `name` says which.
 *
 * `data_layers` is not iD's: it is from the fork "iD Radnetz Berlin" (https://radnetz-mapping.netlify.app, its API.md).
 * Upstream iD has no parameter of that name, so the fork's links are read like any iD link. Its form is
 * `url|name|color|filter|o|tracker` per layer, joined with `;`, and only `%`, `|` and `;` are escaped in a field.
 * Left out, because Maid has nothing like it: `o` (an overlay that takes no clicks, which every data layer is here) and
 * `tracker` (the fork's progress marks). Vector tiles are left out too: the fork draws all their layers without names.
 */
export function fromIdData(value: string, name: string): string | undefined {
  const entries =
    name === FORK_DATA_LAYERS
      ? value
          .split(';')
          .map((part) =>
            part
              .split('|')
              .map((field) => field.replace(/%(?:25|7C|3B)/gi, decodeURIComponent).trim()),
          )
      : [[value.trim()]]
  const layers = entries.flatMap(([url = '', layerName, color = '', filter = '']) => {
    const kind = guessKind(url)
    if (checkLayerUrl(url, kind) !== undefined || kind === 'vector') return []
    const digits = sixDigits(color)
    const parsedFilter = parseFilterText(filter)
    const layer: LinkedLayer = { url, kind }
    if (layerName) layer.name = layerName
    if (digits) layer.color = `#${digits.toLowerCase()}`
    // the fork takes one value: a `|` in it would be two here, so such a filter cannot be kept
    if (parsedFilter) layer.filter = parsedFilter
    return [layer]
  })
  return layers.length > 0 ? serializeLayers(layers) : undefined
}

/** iD's `gpx` takes one address: the first layer that is shown. Its name, colour and filter are lost. */
export function toIdData(value: string): string {
  return parseAsDataLinks.parse(value)?.find((layer) => !layer.hidden)?.url ?? ''
}

/** The name of a layer a link adds: its file name without the extension (.geojson, .json, .gpx, .pmtiles), else the text "Linked data" */
export function linkedLayerName(url: string): string {
  const path = url.split(/[?#]/)[0] ?? ''
  const last =
    path
      .split('/')
      .filter((part) => part !== '')
      .pop() ?? ''
  let name = last.replace(/\.(geojson|json|gpx|pmtiles)$/i, '')
  try {
    name = decodeURIComponent(name)
  } catch {
    // a name that is not encoded properly is shown as it is
  }
  return name.trim() || m.data_layers_linked_name()
}

/** A 32-bit FNV-1a hash of the text, in base 36 */
function hashOf(text: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

/**
 * The id of the layer a link adds: the same for the same address, filter and source layers, so that the map keeps it
 * across reloads, and one file can be shown twice with two filters. Letters, digits and "-", as the layer ids are checked.
 */
export function linkedLayerId(layer: Pick<LinkedLayer, 'url' | 'filter' | 'sourceLayers'>): string {
  const parts = [layer.url]
  if (layer.filter) parts.push(`filter:${filterText(layer.filter)}`)
  if (layer.sourceLayers) parts.push(`layers:${layer.sourceLayers.join('|')}`)
  return `link-${hashOf(parts.join(' '))}`
}

/** A layer the person added, as a link names it */
export function linkOf(layer: DataLayerConfig): LinkedLayer {
  return {
    url: layer.url,
    kind: layer.kind,
    name: layer.name,
    ...(layer.color ? { color: layer.color } : {}),
    ...(layer.filter ? { filter: layer.filter } : {}),
    // the names of a PMTiles file are read from the file
    ...(layer.kind === 'vector' && layer.sourceLayers ? { sourceLayers: layer.sourceLayers } : {}),
  }
}
