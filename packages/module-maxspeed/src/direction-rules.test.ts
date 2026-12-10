import { describe, expect, test } from 'bun:test'
import { parseSpeedRules, readMaxspeed, writeMaxspeed } from '@osm-editor-kit/maid-maxspeed'
import {
  addRule,
  photoIds,
  rulesOf,
  setDirectionRules,
  setSplit,
  signPhotoKey,
  suggestedSpeeds,
} from './field-logic.ts'

const tags = {
  'maxspeed:forward': '60',
  'maxspeed:backward': '50',
  'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)',
}

describe('rules per direction', () => {
  test('each direction shows the common rules', () => {
    const model = readMaxspeed(tags)
    expect(rulesOf(model, 'forward')).toEqual([{ speed: '30', condition: 'Mo-Fr 07:00-17:00' }])
    expect(rulesOf(model, 'backward')).toEqual([{ speed: '30', condition: 'Mo-Fr 07:00-17:00' }])
  })
  test('a common rule changed on one side splits into the directions', () => {
    const model = readMaxspeed(tags)
    const next = setDirectionRules(model, 'forward', [
      { speed: '30', condition: 'Mo-Fr 06:00-18:00' },
    ])
    const written = writeMaxspeed(next)
    expect(written['maxspeed:conditional']).toBeUndefined()
    expect(written['maxspeed:forward:conditional']).toBe('30 @ (Mo-Fr 06:00-18:00)')
    expect(written['maxspeed:backward:conditional']).toBe('30 @ (Mo-Fr 07:00-17:00)')
  })
  test('the same rule on both sides goes back to maxspeed:conditional', () => {
    const split = setDirectionRules(readMaxspeed(tags), 'forward', [])
    expect(writeMaxspeed(split)['maxspeed:backward:conditional']).toBe('30 @ (Mo-Fr 07:00-17:00)')
    const again = setDirectionRules(split, 'forward', [
      { speed: '30', condition: 'Mo-Fr 07:00-17:00' },
    ])
    const written = writeMaxspeed(again)
    expect(written['maxspeed:conditional']).toBe('30 @ (Mo-Fr 07:00-17:00)')
    expect(written['maxspeed:forward:conditional']).toBeUndefined()
    expect(written['maxspeed:backward:conditional']).toBeUndefined()
  })
})

describe('photo of the sign', () => {
  test('the key per direction', () => {
    expect(signPhotoKey('both')).toBe('source:traffic_sign:mapillary')
    expect(signPhotoKey('forward')).toBe('source:traffic_sign:forward:mapillary')
  })
  test('ids of a value', () => {
    expect(photoIds(' 1; 2;;')).toEqual(['1', '2'])
    expect(photoIds(undefined)).toEqual([])
  })
})

// review of 2026-12-10
describe('regrouping keeps which rule wins', () => {
  test('a rule shared later in the list stays with each side', () => {
    const before = {
      'maxspeed:forward': '50',
      'maxspeed:backward': '50',
      'maxspeed:forward:conditional': '30 @ (Mo-Fr 07:00-17:00); 50 @ (12:00-13:00)',
      'maxspeed:backward:conditional': '50 @ (12:00-13:00)',
    }
    const model = readMaxspeed(before)
    const next = setDirectionRules(model, 'forward', [
      ...rulesOf(model, 'forward'),
      { speed: '80', condition: 'wet' },
    ])
    const changes = writeMaxspeed(next, before)
    expect(changes['maxspeed:conditional']).toBeUndefined()
    expect(changes['maxspeed:forward:conditional']).toBe(
      '30 @ (Mo-Fr 07:00-17:00); 50 @ (12:00-13:00); 80 @ wet',
    )
    expect(changes['maxspeed:backward:conditional']).toBe('50 @ (12:00-13:00)')
  })
})

describe('one speed again', () => {
  test('takes the speed that applies forward', () => {
    const model = setSplit(readMaxspeed({ maxspeed: '50', 'maxspeed:backward': '30' }), false)
    expect(model.both.speed).toBe('50')
  })
})

describe('suggested speeds', () => {
  test('a feature without highway gets the general list', () => {
    expect(suggestedSpeeds(undefined)).toContain('30')
  })
})

describe('an own rule', () => {
  test('starts with a condition and stays a rule of its own', () => {
    const model = addRule(readMaxspeed({ 'maxspeed:conditional': '80 @ wet' }), 'both', 'empty')
    const value = writeMaxspeed(model)['maxspeed:conditional']!
    expect(parseSpeedRules(value)).toHaveLength(2)
  })
})
