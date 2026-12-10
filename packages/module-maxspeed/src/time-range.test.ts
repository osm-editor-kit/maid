import { describe, expect, test } from 'bun:test'
import { hourRangeOf, parseTime, suggestedSpeeds } from './field-logic.ts'

describe('parseTime', () => {
  test('typed forms', () => {
    expect(parseTime('7')).toBe('07:00')
    expect(parseTime('730')).toBe('07:30')
    expect(parseTime('7.30')).toBe('07:30')
    expect(parseTime('17:05')).toBe('17:05')
    expect(parseTime('24')).toBe('24:00')
    expect(parseTime('25')).toBeUndefined()
    expect(parseTime('7:60')).toBeUndefined()
    expect(parseTime('abc')).toBeUndefined()
  })
})

describe('hourRangeOf', () => {
  test('first and last hour included, over midnight', () => {
    expect(hourRangeOf(7, 16)).toEqual({ from: '07:00', to: '17:00' })
    expect(hourRangeOf(22, 5)).toEqual({ from: '22:00', to: '06:00' })
    expect(hourRangeOf(20, 23)).toEqual({ from: '20:00', to: '24:00' })
  })
})

describe('suggestedSpeeds', () => {
  test('by road class', () => {
    expect(suggestedSpeeds('motorway')).not.toContain('30')
    expect(suggestedSpeeds('motorway_link')).toContain('80')
    expect(suggestedSpeeds('residential').every((speed) => Number(speed) <= 50)).toBe(true)
  })
})
