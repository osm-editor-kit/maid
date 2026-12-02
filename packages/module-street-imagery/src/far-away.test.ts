import { describe, expect, test } from 'bun:test'
import { isFarFromView, MIN_MARGIN_METRES, widenedBox, type ViewBox } from './far-away.ts'

/** A view in Berlin about 2 km across (zoom 15 on a laptop) */
const BERLIN: ViewBox = [13.39, 52.51, 13.42, 52.525]

describe('isFarFromView', () => {
  test('a photo in the view is near', () => {
    expect(isFarFromView([13.4, 52.52], BERLIN)).toBe(false)
  })

  test('a photo a screen beside the view is still near (a pan keeps it open)', () => {
    // one view width east of the east edge, at the limit
    expect(isFarFromView([13.449, 52.52], BERLIN)).toBe(false)
    expect(isFarFromView([13.4, 52.539], BERLIN)).toBe(false)
  })

  test('a photo more than a screen beside the view is far', () => {
    expect(isFarFromView([13.46, 52.52], BERLIN)).toBe(true)
    expect(isFarFromView([13.4, 52.55], BERLIN)).toBe(true)
  })

  test('a jump to another town is far', () => {
    expect(isFarFromView([11.58, 48.14], BERLIN)).toBe(true)
  })

  test('zooming out keeps a photo near', () => {
    expect(isFarFromView([13.4, 52.52], [13.2, 52.4, 13.6, 52.6])).toBe(false)
  })

  test('zoomed far in, a photo a street away stays near (the floor in metres)', () => {
    // a view about 70 m across; the photo about 250 m east of it
    const view: ViewBox = [13.4, 52.52, 13.401, 52.5205]
    expect(isFarFromView([13.4047, 52.5202], view)).toBe(false)
    // about 1 km away: far
    expect(isFarFromView([13.416, 52.5202], view)).toBe(true)
  })

  test('the floor is at least MIN_MARGIN_METRES each way', () => {
    const [west, south, east, north] = widenedBox([0, 0, 0, 0])
    expect(north * 111_320).toBeCloseTo(MIN_MARGIN_METRES, 0)
    expect(-south * 111_320).toBeCloseTo(MIN_MARGIN_METRES, 0)
    expect(east * 111_320).toBeCloseTo(MIN_MARGIN_METRES, 0)
    expect(-west * 111_320).toBeCloseTo(MIN_MARGIN_METRES, 0)
  })

  test('a view past the antimeridian finds the photo on the other side', () => {
    // MapLibre gives east = 180.02 for a view over the antimeridian; the photo is at -179.99
    expect(isFarFromView([-179.99, -16.5], [179.98, -16.52, 180.02, -16.48])).toBe(false)
    expect(isFarFromView([-170, -16.5], [179.98, -16.52, 180.02, -16.48])).toBe(true)
  })

  test('a view of the whole world keeps every photo near', () => {
    expect(isFarFromView([100, 10], [-200, -80, 200, 80])).toBe(false)
  })
})
