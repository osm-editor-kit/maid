/**
 * The two formats of vector tiles: Mapbox Vector Tiles (`mvt`) and MapLibre Tiles (`mlt`). MapLibre reads both, but a
 * source has to say when it is MLT; it does not look at the answer.
 */
export type TileEncoding = 'mvt' | 'mlt'

const MLT_ADDRESS = /\.mlt(?:[?#]|$)/i

/** The format an address names: `.mlt` at the end of the path is MLT, anything else (`.pbf`, `.mvt`, nothing) is MVT */
export function tileEncodingOfUrl(url: string): TileEncoding {
  return MLT_ADDRESS.test(url.trim()) ? 'mlt' : 'mvt'
}

/** The format a server says its tile has, undefined when the content type does not tell */
export function tileEncodingOfContentType(type: string | null): TileEncoding | undefined {
  if (type === null) return undefined
  if (/maplibre-(?:vector-)?tile/i.test(type)) return 'mlt'
  if (/mapbox-vector-tile|x-protobuf/i.test(type)) return 'mvt'
  return undefined
}
