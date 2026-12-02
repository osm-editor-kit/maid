import { afterEach, describe, expect, it } from 'bun:test'
import { setLocale } from '@osm-editor-kit/maid-i18n'
import { STREET_IMAGES_FIELD_ID, streetImageryPresetChanges } from './image-presets.ts'

describe('the street-level images field', () => {
  afterEach(() => setLocale('en'))

  it('has its label in the language set when it is read (withChanges reads it in makePresets)', () => {
    const label = () => streetImageryPresetChanges.fields[STREET_IMAGES_FIELD_ID]?.label
    expect(label()).toBe('Street-level images')
    setLocale('de')
    expect(label()).toBe('Straßenfotos')
  })
})
