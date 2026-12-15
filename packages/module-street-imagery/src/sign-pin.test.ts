import { describe, expect, test } from 'bun:test'
import { onPin, pinScale } from './sign-pin.ts'

describe('onPin', () => {
  test('the tip is at the place, the plate above it', () => {
    expect(onPin(0, 0, 1)).toBe(true)
    expect(onPin(0, -20, 1)).toBe(true)
    expect(onPin(13, -20, 1)).toBe(true)
    expect(onPin(0, 4, 1)).toBe(false)
    expect(onPin(0, -36, 1)).toBe(false)
    expect(onPin(16, -20, 1)).toBe(false)
  })

  test('beside the tip is not the pin', () => {
    expect(onPin(10, -3, 1)).toBe(false)
    expect(onPin(-10, -3, 1)).toBe(false)
  })

  test('a smaller pin is smaller to hit', () => {
    expect(onPin(0, -28, 1)).toBe(true)
    expect(onPin(0, -28, 0.65)).toBe(false)
  })
})

test('pinScale grows from zoom 15 to 18 and stays there', () => {
  expect(pinScale(13)).toBe(0.65)
  expect(pinScale(16.5)).toBeCloseTo(0.825)
  expect(pinScale(21)).toBe(1)
})
