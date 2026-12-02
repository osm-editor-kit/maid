import { describe, expect, test } from 'bun:test'
import { isSecondClick, switchStep } from './panel-switch.ts'

const listOn = (ids: readonly string[]) => ids.length > 0

describe('switchStep', () => {
  test('on goes off and remembers what was shown', () => {
    expect(switchStep(['panoramax', 'mapillary'], ['panoramax'], listOn, [])).toEqual({
      next: [],
      remember: ['panoramax', 'mapillary'],
    })
  })

  test('off goes back to the remembered value', () => {
    expect(switchStep([], ['mapillary'], listOn, [])).toEqual({
      next: ['mapillary'],
      remember: ['mapillary'],
    })
  })

  test('off with nothing remembered has nothing to switch', () => {
    expect(switchStep([], null, listOn, [])).toBeNull()
    expect(switchStep([], undefined, listOn, [])).toBeNull()
    expect(switchStep([], [], listOn, [])).toBeNull()
  })

  test('off, on, off again returns to the same value', () => {
    const first = switchStep(['panoramax'], null, listOn, [])!
    const back = switchStep(first.next, first.remember, listOn, [])!
    expect(back.next).toEqual(['panoramax'])
    expect(switchStep(back.next, back.remember, listOn, [])!.next).toEqual([])
  })

  test('a boolean switch always has its way back', () => {
    const on = (value: boolean) => value
    expect(switchStep(true, true, on, false)).toEqual({ next: false, remember: true })
    expect(switchStep(false, true, on, false)).toEqual({ next: true, remember: true })
  })
})

describe('isSecondClick', () => {
  test('only the second click of a row switches; a key gives 0', () => {
    expect(isSecondClick({ detail: 1 })).toBe(false)
    expect(isSecondClick({ detail: 2 })).toBe(true)
    expect(isSecondClick({ detail: 3 })).toBe(false)
    expect(isSecondClick({ detail: 0 })).toBe(false)
  })
})
