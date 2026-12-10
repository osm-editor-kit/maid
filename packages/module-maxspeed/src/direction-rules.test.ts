import { describe, expect, test } from 'bun:test'
import { readMaxspeed, writeMaxspeed } from '@osm-editor-kit/maid-maxspeed'
import { photoIds, rulesOf, setDirectionRules, signPhotoKey } from './field-logic.ts'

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
