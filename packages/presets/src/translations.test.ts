import { describe, expect, it } from 'bun:test'
import { loadPresetTranslations } from './translations.ts'

describe('the schema translations', () => {
  it('carry Maid’s corrections: German says Verkehrszeichen', async () => {
    const file = (await loadPresetTranslations('de')) as {
      de: { presets: { fields: Record<string, { label: string }> } }
    }
    expect(file.de.presets.fields.traffic_sign!.label).toBe('Verkehrszeichen')
  })

  it('have no file for English', async () => {
    expect(await loadPresetTranslations('en')).toBeUndefined()
  })
})
