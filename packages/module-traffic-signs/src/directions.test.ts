import { describe, expect, it } from 'bun:test'
import { directionEdits, directionValue, isFolded, isSplit, splitEdits } from './directions.ts'

describe('splitEdits', () => {
  it('moves the sign for both directions to forward when the field splits', () => {
    expect(splitEdits({ traffic_sign: 'DE:240' }, true)).toEqual([
      { key: 'traffic_sign:forward', value: 'DE:240' },
      { key: 'traffic_sign', value: undefined },
    ])
  })

  it('writes nothing when there is no sign to move', () => {
    expect(splitEdits({ highway: 'path' }, true)).toEqual([])
    expect(splitEdits({ highway: 'path' }, false)).toEqual([])
  })

  it('joins both directions into one value, each part once, forward first', () => {
    expect(
      splitEdits(
        { 'traffic_sign:forward': 'DE:240', 'traffic_sign:backward': 'DE:240;DE:1022-10' },
        false,
      ),
    ).toEqual([
      { key: 'traffic_sign', value: 'DE:240;DE:1022-10' },
      { key: 'traffic_sign:forward', value: undefined },
      { key: 'traffic_sign:backward', value: undefined },
    ])
  })
})

describe('isSplit', () => {
  it('is split once a direction has a sign', () => {
    expect(isSplit({ traffic_sign: 'DE:240' })).toBe(false)
    expect(isSplit({ 'traffic_sign:backward': 'DE:239' })).toBe(true)
  })
})

describe('directionEdits', () => {
  const F = 'traffic_sign:forward'
  const B = 'traffic_sign:backward'
  const T = 'traffic_sign'

  it('a sign in one direction is written to that direction only', () => {
    expect(directionEdits({ [F]: 'DE:240' }, 'backward', 'DE:244.1')).toEqual([
      { key: B, value: 'DE:244.1' },
    ])
  })

  it('writes no key that stays as it is: in a multi-selection that would remove it from the other features', () => {
    // the shared tags of two ways, one of which has a forward sign the other lacks
    expect(directionEdits({}, 'backward', 'DE:241')).toEqual([{ key: B, value: 'DE:241' }])
  })

  it('the same sign in both directions folds into traffic_sign', () => {
    expect(
      directionEdits({ [F]: 'DE:240;244.1', [B]: 'DE:240' }, 'backward', 'DE:240;244.1'),
    ).toEqual([
      { key: T, value: 'DE:240;244.1' },
      { key: F, value: undefined },
      { key: B, value: undefined },
    ])
  })

  it('a sign for both directions that was there is kept in the folded value, each part once', () => {
    expect(directionEdits({ [T]: 'DE:1020-30', [F]: 'DE:240' }, 'backward', 'DE:240')[0]).toEqual({
      key: T,
      value: 'DE:1020-30;DE:240',
    })
  })

  it('a folded field shows the one sign in each direction and splits again on an edit', () => {
    const folded = { [T]: 'DE:240' }
    expect(isFolded(folded)).toBe(true)
    expect(directionValue(folded, 'forward')).toBe('DE:240')
    expect(directionValue(folded, 'backward')).toBe('DE:240')
    expect(directionEdits(folded, 'forward', 'DE:241')).toEqual([
      { key: F, value: 'DE:241' },
      { key: B, value: 'DE:240' },
      { key: T, value: undefined },
    ])
  })

  it('removing the sign of one direction leaves the other', () => {
    expect(directionEdits({ [F]: 'DE:240', [B]: 'DE:241' }, 'forward', undefined)).toEqual([
      { key: F, value: undefined },
    ])
  })
})

describe('splitEdits on a way without direction signs', () => {
  it('joining changes nothing', () => {
    expect(splitEdits({ traffic_sign: 'DE:240' }, false)).toEqual([])
  })
})
