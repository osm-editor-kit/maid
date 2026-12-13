import { describe, expect, test } from 'bun:test'
import { radnetzBerlin } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/radnetz-berlin'
import { buildCards, openCount, type Tags } from './cards.ts'
import { gapQuestions } from './questions.ts'

const options = { profile: radnetzBerlin, choices: new Map(), edited: new Set<string>() }
const none = () => undefined

function questionsOf(tags: Tags, side = 'self') {
  const card = buildCards(tags, options).find((c) => c.side === side)
  if (!card) throw new Error(`no ${side} card`)
  return { card, questions: gapQuestions(tags, card) }
}
const summary = (tags: Tags, side?: string) =>
  questionsOf(tags, side).questions.map(
    (q) => `${q.writeKey}: ${q.answers.map((a) => `${a.value}→${a.category}`).join(' ')}`,
  )

describe('gapQuestions', () => {
  test('a foot and cycle path of unknown kind: one question per key, its values as answers', () => {
    expect(summary({ highway: 'path', bicycle: 'designated', foot: 'designated' })).toEqual([
      'segregated: yes→footAndCyclewaySegregated_adjoiningOrIsolated no→footAndCyclewayShared_adjoiningOrIsolated',
      'traffic_sign: DE:241→footAndCyclewaySegregated_adjoiningOrIsolated DE:240→footAndCyclewayShared_adjoiningOrIsolated DE:237→cycleway_adjoiningOrIsolated',
      'bicycle: yes→footwayBicycleYes_adjoiningOrIsolated',
    ])
  })

  test('answers that leave the category unclear and deprecated values are left out', () => {
    // segregated=yes alone does not place a bare cycleway; opposite_track is deprecated
    expect(summary({ highway: 'cycleway' })).toEqual([
      'traffic_sign: DE:241→footAndCyclewaySegregated_adjoiningOrIsolated DE:240→footAndCyclewayShared_adjoiningOrIsolated DE:237→cycleway_adjoiningOrIsolated none→cycleway_adjoiningOrIsolated',
      'cycleway: track→cycleway_adjoiningOrIsolated lane→cyclewayOnHighway_advisoryOrExclusive',
    ])
  })

  test('along a road or not: one yes/no question', () => {
    expect(summary({ highway: 'path', bicycle: 'yes' })).toEqual([
      'is_sidepath: yes→footwayBicycleYes_adjoining no→footwayBicycleYes_isolated',
    ])
  })

  test('the kind of a lane writes the side key', () => {
    const tags = { highway: 'secondary', 'cycleway:right': 'lane', 'cycleway:left': 'no' }
    expect(summary(tags, 'right')).toEqual([
      'cycleway:right:lane: advisory→cyclewayOnHighway_advisory exclusive→cyclewayOnHighway_exclusive',
    ])
  })

  test('the open question counts once, however many tags could answer it', () => {
    const { card } = questionsOf({ highway: 'cycleway' })
    expect(card.gaps.length).toBeGreaterThan(1)
    const withoutGaps = openCount({ ...card, gaps: [] }, none)
    expect(openCount(card, none)).toBe(withoutGaps + 1)
  })
})
