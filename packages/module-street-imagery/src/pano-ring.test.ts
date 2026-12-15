import { describe, expect, test } from 'bun:test'
import { ringFilter, ringPaint, withoutPanoDisks } from './pano-ring.ts'

describe('the ring of a 360° photo', () => {
  test('the package’s disk has no colour, a flat photo’s cone keeps its own', () => {
    expect(withoutPanoDisks('#123456')).toEqual([
      'case',
      ['==', ['get', 'isPano'], true],
      'rgba(0, 0, 0, 0)',
      '#123456',
    ])
  })

  test('the open photo has no ring: it has its marker', () => {
    expect(ringFilter('1')).toEqual([
      'all',
      ['==', ['get', 'isPano'], true],
      ['!=', ['get', 'photoId'], '1'],
    ])
  })

  test('other sequences are fainter only while a photo of a sequence is open', () => {
    expect(ringPaint('#123456', null)['circle-stroke-opacity']).toBe(0.9)
    expect(ringPaint('#123456', 's')['circle-stroke-opacity']).toEqual([
      'case',
      ['==', ['get', 'sequenceId'], 's'],
      0.9,
      0.9 * 0.4,
    ])
  })
})
