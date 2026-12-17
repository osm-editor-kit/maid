import { describe, expect, test } from 'bun:test'
import type { FieldProps } from '@osm-editor-kit/maid-ui'
import type { ReactElement } from 'react'
import * as server from 'react-dom/server'
import { MaxspeedField } from './MaxspeedField.tsx'
import { m } from './messages.ts'

const renderToStaticMarkup = server.renderToStaticMarkup as (node: ReactElement) => string

/** Which sub rows the field shows for these tags */
function subRowsOf(tags: Record<string, string>) {
  const props = {
    id: 'maxspeed',
    field: { id: 'maxspeed', type: 'maxspeed', key: 'maxspeed' },
    tags: { highway: 'residential', ...tags },
    onChange: () => {},
  } as unknown as FieldProps
  const html = renderToStaticMarkup(<MaxspeedField {...props} />)
  return {
    rules: html.includes(m.maxspeed_rules()),
    type: html.includes(`aria-label="${m.maxspeed_type()}"`),
    reason: html.includes(m.maxspeed_reason()),
  }
}

describe('the sub rows of the speed limit', () => {
  test('without any value there is only the speed', () => {
    expect(subRowsOf({})).toEqual({ rules: false, type: false, reason: false })
  })
  test('a speed brings all of them', () => {
    const all = { rules: true, type: true, reason: true }
    expect(subRowsOf({ maxspeed: '30' })).toEqual(all)
    expect(subRowsOf({ 'maxspeed:forward': '30' }).type).toBe(true)
  })
  test('a value of a sub row keeps them, also without a speed', () => {
    expect(subRowsOf({ 'maxspeed:conditional': '30 @ (22:00-06:00)' }).rules).toBe(true)
    expect(subRowsOf({ 'maxspeed:type': 'DE:urban' })).toEqual({
      rules: true,
      type: true,
      reason: false,
    })
    expect(subRowsOf({ 'source:maxspeed': 'DE:urban' }).type).toBe(true)
    expect(subRowsOf({ 'maxspeed:reason': 'Schule' }).reason).toBe(true)
  })
})
