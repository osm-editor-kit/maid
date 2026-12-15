import { describe, expect, test } from 'bun:test'
import { radnetzBerlin } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/radnetz-berlin'
import { tildaGeo } from '@tilda-geo/bicycle-infrastructure-tagging/profiles/tilda-geo'
import { buildCards } from './cards.ts'
import { parseAsProfile, profileList, resolveProfile } from './profile.ts'

describe('profile', () => {
  test('the switch offers the default first, then the other built-in profiles', () => {
    expect(profileList(tildaGeo).map((p) => p.id)).toEqual(['tilda-geo', 'radnetz-berlin'])
    expect(profileList(radnetzBerlin).map((p) => p.id)).toEqual(['radnetz-berlin', 'tilda-geo'])
    const own = { ...tildaGeo, id: 'own' }
    expect(profileList(own).map((p) => p.id)).toEqual(['own', 'tilda-geo', 'radnetz-berlin'])
  })

  test('an unknown id in a link gives the default', () => {
    const profiles = profileList(tildaGeo)
    expect(resolveProfile('radnetz-berlin', profiles, 'tilda-geo')).toBe('radnetz-berlin')
    expect(resolveProfile('hamburg', profiles, 'tilda-geo')).toBe('tilda-geo')
  })

  test('an empty value or an unknown id is no opinion', () => {
    const parser = parseAsProfile(profileList(tildaGeo))
    expect(parser.parse('')).toBeNull()
    expect(parser.parse('radnetz-berln')).toBeNull()
    expect(parser.parse('radnetz-berlin')).toBe('radnetz-berlin')
  })

  test('a segregated path asks for the width and colour of its cycleway part in every profile', () => {
    const tags = {
      highway: 'path',
      bicycle: 'designated',
      foot: 'designated',
      segregated: 'yes',
      is_sidepath: 'yes',
    }
    for (const profile of profileList(tildaGeo)) {
      const keys = buildCards(tags, { profile, choices: new Map(), edited: new Set() }).flatMap(
        (card) => card.attributes.map((attribute) => attribute.key),
      )
      expect(keys).toContain('cycleway:width')
      expect(keys).toContain('cycleway:surface:colour')
      expect(keys).not.toContain('width')
      expect(keys).not.toContain('surface:colour')
    }
  })
})
