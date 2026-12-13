import { afterEach, describe, expect, it } from 'bun:test'
import { setLocale } from '@osm-editor-kit/maid-i18n'
import { createPresets, withChanges } from '@osm-editor-kit/maid-presets'
import { defaultPresetData } from '@osm-editor-kit/maid-presets/default'
import { TRAFFIC_SIGN_FIELD_TYPE, trafficSignPresetChanges } from './presets.ts'

const presets = createPresets(withChanges(defaultPresetData, trafficSignPresetChanges))

function fieldIds(tags: Record<string, string>, geometry: 'line' | 'point' = 'line') {
  const preset = presets.match(tags, geometry)
  if (!preset) throw new Error(`no preset for ${JSON.stringify(tags)}`)
  return presets.fieldsFor(preset, tags, geometry).map((field) => field.id)
}

describe('trafficSignPresetChanges', () => {
  it('applies to the default data without an error', () => {
    expect(() => withChanges(defaultPresetData, trafficSignPresetChanges)).not.toThrow()
  })

  it('shows the way sign on a residential road, with the field type of the module', () => {
    const preset = presets.match({ highway: 'residential' }, 'line')
    expect(preset?.id).toBe('highway/residential')
    const fields = presets.fieldsFor(preset!, { highway: 'residential' }, 'line')
    const sign = fields.find((field) => field.id === 'traffic_sign_way')
    expect(sign?.type).toBe(TRAFFIC_SIGN_FIELD_TYPE)
    expect(sign?.key).toBe('traffic_sign')
    expect(sign?.label).toBe('Traffic Sign')
  })

  it('shows the way sign on secondary, tertiary, unclassified and road, each named on its own', () => {
    expect(fieldIds({ highway: 'secondary' })).toContain('traffic_sign_way')
    expect(fieldIds({ highway: 'tertiary' })).toContain('traffic_sign_way')
    expect(fieldIds({ highway: 'unclassified' })).toContain('traffic_sign_way')
  })

  it('shows the way sign on cycleways, paths and footways', () => {
    expect(fieldIds({ highway: 'cycleway' })).toContain('traffic_sign_way')
    expect(fieldIds({ highway: 'path', bicycle: 'designated' })).toContain('traffic_sign_way')
    expect(fieldIds({ highway: 'footway' })).toContain('traffic_sign_way')
  })

  it('has no fields of their own for the directions: the way sign holds them', () => {
    const ids = fieldIds({ highway: 'residential', 'traffic_sign:forward': 'DE:274' })
    expect(ids).toContain('traffic_sign_way')
    expect(ids).not.toContain('traffic_sign_forward')
  })

  it('shows the side fields only once they have a value', () => {
    expect(fieldIds({ highway: 'residential', 'cycleway:right:traffic_sign': 'DE:237' })).toContain(
      'cycleway_right_traffic_sign',
    )
    expect(fieldIds({ highway: 'residential', 'sidewalk:left:traffic_sign': 'DE:239' })).toContain(
      'sidewalk_left_traffic_sign',
    )
  })

  it('shows the way sign on paths but no side fields', () => {
    const ids = fieldIds({ highway: 'footway', 'traffic_sign:backward': 'DE:239' })
    expect(ids).toContain('traffic_sign_way')
    expect(ids).not.toContain('cycleway_right_traffic_sign')
  })

  it('gives the sign presets the picker in place of the base traffic_sign field, first in the list', () => {
    const signs: Record<string, string>[] = [
      { highway: 'traffic_sign', traffic_sign: 'DE:274' },
      { traffic_sign: 'DE:283-10' },
    ]
    for (const tags of signs) {
      const ids = fieldIds(tags, 'point')
      expect(ids[0]).toBe('traffic_sign_node')
      expect(ids).not.toContain('traffic_sign')
      expect(ids).not.toContain('traffic_sign_way')
    }
    const preset = presets.match({ highway: 'traffic_sign' }, 'point')!
    const field = presets.fieldsFor(preset, {}, 'point').find((f) => f.id === 'traffic_sign_node')
    expect(field?.type).toBe(TRAFFIC_SIGN_FIELD_TYPE)
    expect(field?.key).toBe('traffic_sign')
  })
})

describe('the field labels follow the language', () => {
  afterEach(() => setLocale('en'))

  it('are read when withChanges runs, not when the module loads', () => {
    const labelOf = () => {
      const made = createPresets(withChanges(defaultPresetData, trafficSignPresetChanges))
      const preset = made.match({ highway: 'residential' }, 'line')
      const fields = made.fieldsFor(preset!, { highway: 'residential' }, 'line')
      return fields.find((field) => field.id === 'traffic_sign_way')?.label
    }
    setLocale('de')
    expect(labelOf()).toBe('Verkehrszeichen')
    setLocale('fr')
    expect(labelOf()).toBe('Panneau de signalisation')
    setLocale('en')
    expect(labelOf()).toBe('Traffic Sign')
  })
})
