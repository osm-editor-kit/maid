import { describe, expect, it } from 'bun:test'
import { photoEntries } from './palette.ts'
import type { OverlayId, PhotoKind } from './state.ts'

function rows(providers: OverlayId[], token = 'token') {
  const chosen: { providers?: OverlayId[]; kind?: PhotoKind } = {}
  const entries = photoEntries(
    {
      kind: 'all',
      providers,
      chooseKind: (kind) => (chosen.kind = kind),
      chooseProviders: (ids) => (chosen.providers = ids),
    },
    token,
  )
  return { chosen, row: (id: string) => entries.find((e) => e.id === `street-imagery:${id}`)! }
}

describe('photos in the palette', () => {
  it('turns one layer on and leaves the others', () => {
    const { chosen, row } = rows(['panoramax'])
    expect(row('mapillary').on).toBe(false)
    row('mapillary').run()
    expect(chosen.providers).toEqual(['panoramax', 'mapillary'])
  })

  it('turns the traffic signs off without the photos', () => {
    const { chosen, row } = rows(['mapillary', 'mapillary-signs'])
    expect(row('mapillary-signs').on).toBe(true)
    row('mapillary-signs').run()
    expect(chosen.providers).toEqual(['mapillary'])
  })

  it('says why Mapillary cannot be turned on without a token', () => {
    const { row } = rows([], '')
    expect(row('mapillary').reason).toBeDefined()
    expect(row('mapillary-signs').reason).toBeDefined()
    expect(row('panoramax').reason).toBeUndefined()
  })

  it('offers the kind of photos only while photos are on', () => {
    expect(rows(['mapillary-signs']).row('kind:pano').reason).toBeDefined()
    const { chosen, row } = rows(['mapillary'])
    expect(row('kind:pano').reason).toBeUndefined()
    row('kind:pano').run()
    expect(chosen.kind).toBe('pano')
  })
})
