import { defineModule } from '@osm-editor-kit/maid-core'
import { MAXSPEED_KEYS } from '@osm-editor-kit/maid-maxspeed'
import type { PresetChanges } from '@osm-editor-kit/maid-presets'
import { MAXSPEED_FIELD_TYPE, MaxspeedField } from './MaxspeedField.tsx'
import { m } from './messages.ts'

/**
 * The speed limit editor's module: registers `inspector.field` the field type `maxspeed`. The app's presets take
 * maxspeedPresetChanges, which gives the schema's `maxspeed` field this type and all keys of the editor, so every
 * road preset that lists the field shows the editor.
 */
export function maxspeed() {
  return defineModule({
    id: 'maxspeed',
    setup(api) {
      api.register('inspector.field', {
        id: 'maxspeed',
        type: MAXSPEED_FIELD_TYPE,
        component: MaxspeedField,
      })
    },
  })
}

/** iD's `maxspeed` field (a speed on one key) becomes the editor of all maxspeed keys; its id stays, so the presets keep it */
export const maxspeedPresetChanges: PresetChanges = {
  fields: {
    maxspeed: {
      type: MAXSPEED_FIELD_TYPE,
      get label() {
        return m.maxspeed_field_label()
      },
      key: 'maxspeed',
      keys: MAXSPEED_KEYS.filter((key) => key !== 'maxspeed'),
    },
  },
}

export { MaxspeedField, MAXSPEED_FIELD_TYPE, findingText } from './MaxspeedField.tsx'
export { WeekChart } from './WeekChart.tsx'
