import { describe, expect, test } from 'bun:test'
import { shownFieldFocus } from './field-focus.ts'
import type { FieldFocus } from './fields/shared.ts'

const left: FieldFocus = { fieldId: 'cycleway', key: 'cycleway:left', value: 'no', side: 'left' }
const right: FieldFocus = {
  fieldId: 'cycleway',
  key: 'cycleway:right',
  value: 'no',
  side: 'right',
}
const name: FieldFocus = { fieldId: 'name', key: 'name', value: 'A' }
const shows = (focus: FieldFocus) => focus.side !== undefined

describe('shownFieldFocus', () => {
  test('a hover shows while a field with nothing for the map has the focus', () => {
    expect(shownFieldFocus({ focused: name, hovered: left, latest: 'hovered' }, shows)).toBe(left)
    expect(shownFieldFocus({ focused: name, hovered: left, latest: 'focused' }, shows)).toBe(left)
  })

  test('the newest of two controls the map can show wins', () => {
    expect(shownFieldFocus({ focused: right, hovered: left, latest: 'hovered' }, shows)).toBe(left)
    expect(shownFieldFocus({ focused: right, hovered: left, latest: 'focused' }, shows)).toBe(right)
  })

  test('the focused field stays while the pointer is elsewhere (its dropdown) or on a field without a mark', () => {
    expect(shownFieldFocus({ focused: right, hovered: null, latest: 'hovered' }, shows)).toBe(right)
    expect(shownFieldFocus({ focused: right, hovered: name, latest: 'hovered' }, shows)).toBe(right)
  })

  test('an option button under the pointer comes before everything', () => {
    const option: FieldFocus = { fieldId: 'd', key: 'direction', value: 'forward', option: true }
    expect(shownFieldFocus({ focused: right, hovered: option, latest: 'focused' }, shows)).toBe(
      option,
    )
  })

  test('nothing to show', () => {
    expect(shownFieldFocus({ focused: name, hovered: null, latest: 'focused' }, shows)).toBeNull()
  })
})
