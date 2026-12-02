import { afterEach, describe, expect, it } from 'bun:test'
import { setLocale } from '@osm-editor-kit/maid-i18n'
import { createPresets, withChanges } from '@osm-editor-kit/maid-presets'
import { defaultPresetData } from '@osm-editor-kit/maid-presets/default'
import { golfPresetChanges } from './presets.ts'

// `withChanges` runs in the app's makePresets, after the page's language is set: the texts are read then
describe('the golf presets follow the language', () => {
  afterEach(() => setLocale('en'))

  const made = () => createPresets(withChanges(defaultPresetData, golfPresetChanges))
  const courseHoles = () => {
    const presets = made()
    const tags = { leisure: 'golf_course' }
    const preset = presets.match(tags, 'area')
    return presets.fieldsFor(preset, tags, 'area').find((field) => field.id === 'golf_course_holes')
  }

  it('English: the texts as before', () => {
    expect(courseHoles()?.label).toBe('Holes')
    expect(courseHoles()?.options?.find((option) => option.value === '18_hole')?.label).toBe(
      '18 holes',
    )
    expect(made().match({ golf: 'bunker' }, 'area').name).toBe('Sand Trap')
  })

  it('German: the field, its options and the replaced bunker preset', () => {
    setLocale('de')
    expect(courseHoles()?.label).toBe('Bahnen')
    expect(courseHoles()?.options?.find((option) => option.value === '18_hole')?.label).toBe(
      '18 Bahnen',
    )
    expect(made().match({ golf: 'bunker' }, 'area').name).toBe('Bunker')
  })
})
