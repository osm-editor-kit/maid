import { describe, expect, it } from 'bun:test'
import { tagVariants } from '@osm-editor-kit/maid-ui'
import { WAY_SIGN_KEYS } from './directions.ts'
import { shownValues, takeOverEdits } from './mixed.ts'

const ways: Record<string, string>[] = [
  { highway: 'residential', traffic_sign: 'DE:274.1[30]' },
  { highway: 'residential', 'traffic_sign:forward': 'DE:220' },
  { highway: 'residential' },
  { highway: 'service', traffic_sign: 'DE:274.1[30]' },
]

describe('the signs of several ways', () => {
  it('a way with a sign for one direction is not among the ways without a sign', () => {
    expect(tagVariants(ways, WAY_SIGN_KEYS)).toEqual([
      { values: { traffic_sign: 'DE:274.1[30]' }, count: 2 },
      { values: { 'traffic_sign:forward': 'DE:220' }, count: 1 },
      { values: {}, count: 1 },
    ])
  })

  it('lists the directions before the sign for both', () => {
    const [variant] = tagVariants(
      [{ traffic_sign: 'DE:240', 'traffic_sign:backward': 'DE:220' }],
      WAY_SIGN_KEYS,
    )
    expect(shownValues(variant!, WAY_SIGN_KEYS)).toEqual([
      { key: 'traffic_sign:backward', value: 'DE:220' },
      { key: 'traffic_sign', value: 'DE:240' },
    ])
  })
})

describe('takeOverEdits', () => {
  it("sets the value and removes the field's other keys, so every way ends up the same", () => {
    expect(takeOverEdits({ traffic_sign: 'DE:240' }, WAY_SIGN_KEYS)).toEqual([
      { key: 'traffic_sign:forward', value: undefined },
      { key: 'traffic_sign:backward', value: undefined },
      { key: 'traffic_sign', value: 'DE:240' },
    ])
  })

  it('takes over "no sign" by removing every key', () => {
    expect(takeOverEdits({}, ['cycleway:left:traffic_sign'])).toEqual([
      { key: 'cycleway:left:traffic_sign', value: undefined },
    ])
  })
})
