import { describe, expect, test } from 'bun:test'
import { tileEncodingOfContentType, tileEncodingOfUrl } from './tile-encoding.ts'

describe('the format of vector tiles', () => {
  test('from the address: only .mlt is MLT', () => {
    expect(tileEncodingOfUrl('https://t.example.org/roads/{z}/{x}/{y}.mlt')).toBe('mlt')
    expect(tileEncodingOfUrl('https://t.example.org/roads/{z}/{x}/{y}.mlt?key=1')).toBe('mlt')
    for (const end of ['', '.mvt', '.pbf', '?format=x.mlt.y'])
      expect(tileEncodingOfUrl(`https://t.example.org/roads/{z}/{x}/{y}${end}`)).toBe('mvt')
  })

  test('from the content type, undefined when it does not tell', () => {
    expect(tileEncodingOfContentType('application/vnd.maplibre-vector-tile')).toBe('mlt')
    expect(tileEncodingOfContentType('application/vnd.maplibre-tile')).toBe('mlt')
    expect(tileEncodingOfContentType('application/x-protobuf')).toBe('mvt')
    expect(tileEncodingOfContentType('application/vnd.mapbox-vector-tile')).toBe('mvt')
    expect(tileEncodingOfContentType('text/plain')).toBeUndefined()
    expect(tileEncodingOfContentType(null)).toBeUndefined()
  })
})
