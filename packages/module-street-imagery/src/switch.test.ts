import { describe, expect, it } from 'bun:test'
import { getLastProviders, streetImageryActions } from './street-imagery-store.ts'
import { photoSwitchStep } from './switch.tsx'

describe('photoSwitchStep', () => {
  it('switches the layers on off and remembers them', () => {
    expect(photoSwitchStep(['panoramax', 'mapillary-signs'], [])).toEqual({
      next: [],
      remember: ['panoramax', 'mapillary-signs'],
    })
  })

  it('switches the remembered layers back on', () => {
    expect(photoSwitchStep([], ['mapillary'])).toEqual({
      next: ['mapillary'],
      remember: ['mapillary'],
    })
  })

  it('has nothing to switch while off with nothing remembered', () => {
    expect(photoSwitchStep([], [])).toBeNull()
  })
})

describe('the remembered layers', () => {
  it('a choice with layers on is remembered; switching all off keeps the last one', () => {
    streetImageryActions.setLastProviders([])
    streetImageryActions.setProviders(['panoramax'])
    expect(getLastProviders()).toEqual(['panoramax'])
    streetImageryActions.setProviders(['panoramax', 'mapillary'])
    expect(getLastProviders()).toEqual(['panoramax', 'mapillary'])
    streetImageryActions.setProviders([])
    expect(getLastProviders()).toEqual(['panoramax', 'mapillary'])
    const back = photoSwitchStep([], getLastProviders())
    expect(back?.next).toEqual(['panoramax', 'mapillary'])
  })
})
