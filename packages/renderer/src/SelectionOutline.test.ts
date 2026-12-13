import { describe, expect, it } from 'bun:test'
import { topLayerIds } from './SelectionOutline'

describe('topLayerIds', () => {
  it('puts the helpers above the outline, each in its order in the style', () => {
    const order = [
      'line-casing',
      'preview-glow',
      'preview-line',
      'field-band',
      'measure-line',
      'module-lane',
      'selection-outline-edge',
      'selection-outline',
    ]
    expect(topLayerIds(order)).toEqual([
      'selection-outline-edge',
      'selection-outline',
      'preview-glow',
      'preview-line',
      'field-band',
      'measure-line',
    ])
  })
})
