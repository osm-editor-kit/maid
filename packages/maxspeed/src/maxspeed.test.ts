import { describe, expect, test } from 'bun:test'
import { cleanup, findings } from './cleanup.ts'
import { normalizeCondition, normalizeConditional, parseSpeedRules } from './conditional.ts'
import { readTimes, scheduleOf } from './schedule.ts'
import { normalizeSpeed, speedKind, speedKmh } from './speed.ts'
import { impliedSpeed, normalizeType, readMaxspeed, typeOf, writeMaxspeed } from './tags.ts'

describe('speed', () => {
  test.each([
    ['30', '30'],
    [' 30 ', '30'],
    ['30 km/h', '30'],
    ['30kmh', '30'],
    ['30mph', '30 mph'],
    ['None', 'none'],
    ['Walk', 'walk'],
    ['DE:zone30', 'DE:zone30'],
  ])('%p → %p', (input, output) => expect(normalizeSpeed(input)).toBe(output))

  test('kinds and km/h', () => {
    expect(speedKind('50')).toBe('number')
    expect(speedKind('DE:urban')).toBe('country')
    expect(speedKind('30;50')).toBe('unknown')
    expect(speedKmh('none')).toBe(Number.POSITIVE_INFINITY)
    expect(speedKmh('walk')).toBe(7)
    expect(speedKmh('20 mph')).toBeCloseTo(32.18)
  })
})

describe('conditional spelling', () => {
  test.each([
    ['30 @ (Mo-Fr 07:00-17:00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30@(Mo-Fr 07:00-17:00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (mo-fr 7:00-17:00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo - Fr 06:00 - 18:00)', '30 @ (Mo-Fr 06:00-18:00)'],
    ['30 @ (Mo-Fr 07-17)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo-Fr 7-17 Uhr)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo-Fr 07.00-17.00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo-Fr: 07:00-17:00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mon-Fri 07:00-17:00)', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo-Thu 07:00-17:00; Fr 07:00-16:00)', '30 @ (Mo-Th 07:00-17:00; Fr 07:00-16:00)'],
    ['30 @ (Di, Do 17:00-22:00)', '30 @ (Tu,Th 17:00-22:00)'],
    ['30 @ (Sa-So; PH)', '30 @ (Sa-Su; PH)'],
    ['30 @ (Mo-Fr 07:00-08:00, 13:00-15:00)', '30 @ (Mo-Fr 07:00-08:00,13:00-15:00)'],
    ['30 @ Mo-Fr 07:00-17:00', '30 @ (Mo-Fr 07:00-17:00)'],
    ['30 @ (Mo-Fr 07:00-17:00', '30 @ (Mo-Fr 07:00-17:00)'],
    ['80 @ wet', '80 @ wet'],
    ['80 @ (wet)', '80 @ wet'],
    ['30 @ (weight > 7.5)', '30 @ (weight>7.5)'],
    ['30 km/h @ (22:00-06:00)', '30 @ (22:00-06:00)'],
    ['50@(06:00-10:00,18:00-22:00)', '50 @ (06:00-10:00,18:00-22:00)'],
    ['30 @ (Mo-Fr 07:00-17:00); 80 @ wet', '30 @ (Mo-Fr 07:00-17:00); 80 @ wet'],
    ['30 @ Mo-Fr 06:00-08:00; Sa 08:00-12:00', '30 @ (Mo-Fr 06:00-08:00; Sa 08:00-12:00)'],
  ])('%p → %p', (input, output) => expect(normalizeConditional(input)).toBe(output))

  test('a date range next to a month stays a date', () => {
    expect(normalizeCondition('Nov 01-15')).toBe('Nov 01-15')
  })

  test('rules', () => {
    expect(parseSpeedRules('30 @ (Mo-Fr 07:00-17:00); none @ (22:00-06:00)')).toEqual([
      { speed: '30', condition: 'Mo-Fr 07:00-17:00' },
      { speed: 'none', condition: '22:00-06:00' },
    ])
  })
})

describe('reading times', () => {
  test('weekdays and times', () => {
    expect(readTimes('Mo-Fr 07:00-17:00')).toEqual({
      kind: 'times',
      parts: [{ days: ['Mo', 'Tu', 'We', 'Th', 'Fr'], ranges: [[420, 1020]] }],
      schoolHolidaysOff: false,
    })
  })
  test('other conditions', () => {
    expect(readTimes('wet')).toEqual({ kind: 'other', category: 'weather' })
    expect(readTimes('weight>7.5')).toEqual({ kind: 'other', category: 'vehicle' })
    expect(readTimes('May-Oct')).toEqual({ kind: 'other', category: 'season' })
    expect(readTimes('Mo-Fr 07:00-17:030')).toEqual({ kind: 'unreadable' })
  })
  test('school holidays off', () => {
    const reading = readTimes('Mo-Fr 07:00-17:00; PH off; SH off')
    expect(reading.kind === 'times' && reading.schoolHolidaysOff).toBe(true)
  })
})

describe('schedule', () => {
  test('30 on workdays during the day, 50 otherwise', () => {
    const schedule = scheduleOf('50', [{ speed: '30', condition: 'Mo-Fr 07:00-17:00' }])
    expect(schedule.timed).toBe(true)
    expect(schedule.rows.map((row) => row.days)).toEqual([
      ['Mo', 'Tu', 'We', 'Th', 'Fr'],
      ['Sa', 'Su', 'PH'],
    ])
    expect(schedule.rows[0]!.segments).toEqual([
      { from: 0, to: 420, speed: '50' },
      { from: 420, to: 1020, speed: '30' },
      { from: 1020, to: 1440, speed: '50' },
    ])
  })

  test('the screenshot: Mo–Fr 07–18, Sa 07–14', () => {
    const schedule = scheduleOf('50', [
      { speed: '30', condition: 'Mo-Fr 07:00-18:00; Sa 07:00-14:00' },
    ])
    expect(schedule.rows.map((row) => row.days)).toEqual([
      ['Mo', 'Tu', 'We', 'Th', 'Fr'],
      ['Sa'],
      ['Su', 'PH'],
    ])
  })

  test('night rule over midnight, holidays like every day', () => {
    const schedule = scheduleOf('50', [{ speed: '30', condition: '22:00-06:00' }])
    expect(schedule.rows).toHaveLength(1)
    expect(schedule.rows[0]!.days).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su', 'PH'])
    expect(schedule.rows[0]!.segments.map((s) => s.speed)).toEqual(['30', '50', '30'])
  })

  test('a later rule wins; wet is listed apart', () => {
    const schedule = scheduleOf('50', [
      { speed: '30', condition: '06:00-22:00' },
      { speed: '40', condition: 'Sa,Su 06:00-22:00' },
      { speed: '30', condition: 'wet' },
    ])
    expect(schedule.rows.map((row) => row.segments[1]!.speed)).toEqual(['30', '40', '30'])
    expect(schedule.rows.at(-1)!.days).toEqual(['PH'])
    expect(schedule.others).toEqual([{ speed: '30', condition: 'wet', category: 'weather' }])
  })

  test('a rule that repeats the speed changes nothing', () => {
    expect(scheduleOf('30', [{ speed: '30', condition: '22:00-06:00' }]).timed).toBe(false)
  })
})

describe('model', () => {
  test('round trip', () => {
    const tags = {
      maxspeed: '50',
      'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)',
      'maxspeed:reason': 'Lärmschutz',
    }
    const model = readMaxspeed(tags)
    expect(model.split).toBe(false)
    expect(writeMaxspeed(model)).toEqual({
      maxspeed: '50',
      'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)',
      'maxspeed:forward': undefined,
      'maxspeed:forward:conditional': undefined,
      'maxspeed:backward': undefined,
      'maxspeed:backward:conditional': undefined,
      'maxspeed:type': undefined,
      'source:maxspeed': undefined,
      'maxspeed:reason': 'Lärmschutz',
    })
  })
})

describe('cleanup', () => {
  test('key order', () => {
    expect(cleanup({ maxspeed: '50', 'maxspeed:conditional:forward': '30@(22:00-06:00)' })).toEqual(
      {
        'maxspeed:conditional:forward': undefined,
        'maxspeed:forward:conditional': '30 @ (22:00-06:00)',
      },
    )
  })

  test('the same speed both ways', () => {
    expect(cleanup({ 'maxspeed:forward': '30', 'maxspeed:backward': '30' })).toEqual({
      maxspeed: '30',
      'maxspeed:forward': undefined,
      'maxspeed:backward': undefined,
    })
  })

  test('the same rules both ways', () => {
    expect(
      cleanup({
        maxspeed: '50',
        'maxspeed:forward:conditional': '30 @ (22:00-06:00)',
        'maxspeed:backward:conditional': '30 @ (22:00-06:00)',
      }),
    ).toEqual({
      'maxspeed:conditional': '30 @ (22:00-06:00)',
      'maxspeed:forward:conditional': undefined,
      'maxspeed:backward:conditional': undefined,
    })
  })

  test('a country value in maxspeed', () => {
    expect(cleanup({ maxspeed: 'DE:zone30' })).toEqual({
      maxspeed: '30',
      'maxspeed:type': 'DE:zone30',
    })
    expect(cleanup({ maxspeed: 'DE:zone:30', 'maxspeed:type': 'sign' })).toEqual({
      maxspeed: '30',
    })
  })

  test('hints have no changes', () => {
    const found = findings({
      maxspeed: '30',
      'maxspeed:conditional': '30 @ (22:00-06:00); 30 @ (Mo-Fr 07:00-17:030)',
    })
    expect(found.map((finding) => finding.id).sort()).toEqual([
      'ruleRepeatsSpeed',
      'ruleRepeatsSpeed',
      'unreadableCondition',
    ])
    expect(found.every((finding) => finding.changes === undefined)).toBe(true)
  })

  test('nothing to do', () => {
    expect(cleanup({ maxspeed: '50', 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)' })).toEqual(
      {},
    )
  })
})

describe('kind of limit', () => {
  test('spellings of taginfo Germany', () => {
    expect(normalizeType('DEːurban')).toBe('DE:urban')
    expect(normalizeType('DE;zone30')).toBe('DE:zone30')
    expect(normalizeType('DE.zone30')).toBe('DE:zone30')
    expect(normalizeType('DEurban')).toBe('DE:urban')
    expect(normalizeType('de:rural')).toBe('DE:rural')
    expect(normalizeType('DE:Zone30')).toBe('DE:zone30')
    expect(normalizeType('DE:zone:30')).toBe('DE:zone30')
    expect(normalizeType('traffic_sign')).toBe('sign')
    expect(normalizeType('survey')).toBe('survey')
  })

  test('source:maxspeed is read when it names a kind of limit', () => {
    expect(typeOf({ 'source:maxspeed': 'DE:zone:30' })).toEqual({
      value: 'DE:zone30',
      key: 'source:maxspeed',
    })
    expect(typeOf({ 'source:maxspeed': 'survey' })).toEqual({ value: '', key: undefined })
    expect(typeOf({ 'maxspeed:type': 'sign', 'source:maxspeed': 'DE:urban' })).toEqual({
      value: 'sign',
      key: 'maxspeed:type',
    })
  })

  test('cleanup fixes maxspeed:type, not source:maxspeed', () => {
    expect(cleanup({ maxspeed: '30', 'maxspeed:type': 'DEːzone30' })).toEqual({
      'maxspeed:type': 'DE:zone30',
    })
    expect(cleanup({ maxspeed: '30', 'source:maxspeed': 'DE:zone:30' })).toEqual({})
  })
})

describe('reason', () => {
  test('zone30 is the kind of limit', () => {
    expect(cleanup({ maxspeed: '30', 'maxspeed:reason': 'zone30' })).toEqual({
      'maxspeed:reason': undefined,
      'maxspeed:type': 'DE:zone30',
    })
  })

  test('maxspeed:reason:de moves to maxspeed:reason', () => {
    expect(cleanup({ maxspeed: '30', 'maxspeed:reason:de': 'Luftreinhaltung' })).toEqual({
      'maxspeed:reason:de': undefined,
      'maxspeed:reason': 'Luftreinhaltung',
    })
    expect(
      cleanup({ maxspeed: '30', 'maxspeed:reason': 'noise', 'maxspeed:reason:de': 'Lärmschutz' }),
    ).toEqual({})
  })
})

describe('implied speed', () => {
  test('from maxspeed:type or source:maxspeed', () => {
    expect(impliedSpeed({ 'maxspeed:type': 'DE:urban' })?.speed).toBe('50')
    expect(impliedSpeed({ 'source:maxspeed': 'DE:zone:30' })).toEqual({
      speed: '30',
      key: 'source:maxspeed',
      type: 'DE:zone:30',
    })
    expect(impliedSpeed({ 'maxspeed:type': 'sign' })).toBeUndefined()
  })
})

describe('conditional without maxspeed', () => {
  test('is a finding without any speed', () => {
    const ids = findings({ 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)' }).map((f) => f.id)
    expect(ids).toContain('conditionalWithoutSpeed')
  })
  test('is fine with a speed per direction', () => {
    const ids = findings({
      'maxspeed:forward': '60',
      'maxspeed:backward': '50',
      'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00)',
    }).map((f) => f.id)
    expect(ids).not.toContain('conditionalWithoutSpeed')
  })
})

// review of 2026-12-10: values the cleaning must keep as written
describe('kept as written', () => {
  test.each([
    ['30 @ (Mo-Fr 07:00-17:00) AND wet', '30 @ (Mo-Fr 07:00-17:00) AND wet'],
    ['30 @ (do not pass)', '30 @ (do not pass)'],
    ['30 @ (Mo-Fr, so lange Schule)', '30 @ (Mo-Fr, so lange Schule)'],
    ['30 @ (week 1-12)', '30 @ (week 1-12)'],
    ['30 @ (lanes 1-2)', '30 @ (lanes 1-2)'],
    ['80 @ wet; 30', '80 @ wet; 30'],
  ])('%p → %p', (input, output) => expect(normalizeConditional(input)).toBe(output))

  test('a comma is no decimal point', () => {
    expect(normalizeSpeed('30,50')).toBe('30,50')
    expect(cleanup({ maxspeed: '30,50' }).maxspeed).toBeUndefined()
  })

  test('an edit of one key leaves the others as written', () => {
    const tags = {
      maxspeed: '50',
      'maxspeed:conditional': '30 @ (Mo-Fr 07:00-17:00) "Schulweg"',
      'maxspeed:forward:conditional': ' ; ',
      'source:maxspeed': ' survey ',
    }
    const model = { ...readMaxspeed(tags), type: 'DE:urban' }
    const changes = writeMaxspeed(model, tags)
    expect(changes['maxspeed:conditional']).toBe(tags['maxspeed:conditional'])
    expect(changes['maxspeed:forward:conditional']).toBe(' ; ')
    expect(changes['source:maxspeed']).toBe(' survey ')
    expect(changes['maxspeed:type']).toBe('DE:urban')
  })
})

describe('a zone in maxspeed keeps its kind', () => {
  test('with a free-text source the kind goes to maxspeed:type', () => {
    expect(cleanup({ maxspeed: 'DE:urban', 'source:maxspeed': 'survey' })).toEqual({
      maxspeed: '50',
      'maxspeed:type': 'DE:urban',
    })
  })

  test('a direction is only reported: it has no key for its kind', () => {
    expect(cleanup({ 'maxspeed:forward': 'DE:zone30' })['maxspeed:forward']).toBeUndefined()
  })
})
