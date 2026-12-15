import { describe, expect, test } from 'bun:test'
import { centerTarget } from './center-target.ts'

const viewport = { width: 800, height: 600 }
const center: [number, number] = [13.4, 52.5]
// at zoom 16 a degree of longitude is 512 * 2^16 / 360 ≈ 93,200 px: 0.002° ≈ 186 px
const small = {
  bounds: [13.5, 52.5, 13.502, 52.5005] as [number, number, number, number],
  start: [13.5, 52.5] as const,
}

describe('centerTarget', () => {
  test('keeps the zoom and centres a way that fits', () => {
    const target = centerTarget({ ...small, viewport, zoom: 16, center })
    expect(target?.kind).toBe('fits')
    expect(target?.zoom).toBe(16)
    expect(target?.center[0]).toBeCloseTo(13.501, 6)
  })
  test('no move when the way is centred already', () => {
    expect(
      centerTarget({ ...small, viewport, zoom: 16, center: [13.501, 52.50025] }),
    ).toBeUndefined()
  })
  test('zooms out only as far as needed, at most one level', () => {
    // 0.01° ≈ 932 px at zoom 16: needs about 0.2 levels
    const target = centerTarget({
      bounds: [13.5, 52.5, 13.51, 52.5005],
      start: [13.5, 52.5],
      viewport,
      zoom: 16,
      center,
    })
    expect(target?.kind).toBe('zoomed-out')
    expect(target?.zoom).toBeLessThan(16)
    expect(target?.zoom).toBeGreaterThan(15)
  })
  test('does not zoom out below the zoom at which data loads: the way starts at its start', () => {
    const way = {
      bounds: [13.5, 52.5, 13.51, 52.5005] as [number, number, number, number],
      start: [13.5, 52.5] as const,
      viewport,
      zoom: 15.1,
      center,
    }
    const long = { ...way, bounds: [13.5, 52.5, 13.52, 52.5005] as typeof way.bounds }
    expect(centerTarget({ ...long, minZoom: 15 })).toEqual({
      center: [13.5, 52.5],
      zoom: 15.1,
      kind: 'start',
    })
    expect(centerTarget({ ...long, minZoom: 14 })?.kind).toBe('zoomed-out')
  })
  test('a way too long for one level keeps the zoom and starts at its start', () => {
    const target = centerTarget({
      bounds: [13.5, 52.5, 13.6, 52.5005],
      start: [13.5, 52.5],
      viewport,
      zoom: 16,
      center,
    })
    expect(target).toEqual({ center: [13.5, 52.5], zoom: 16, kind: 'start' })
  })
  test('a turned map needs room for the turned box', () => {
    const north = centerTarget({
      ...small,
      viewport: { width: 800, height: 200 },
      zoom: 16,
      center,
    })
    const turned = centerTarget({
      ...small,
      viewport: { width: 800, height: 200 },
      zoom: 16,
      center,
      bearing: 90,
    })
    expect(north?.kind).toBe('fits')
    expect(turned?.kind).not.toBe('fits')
  })
})
