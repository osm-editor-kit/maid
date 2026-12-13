import { describe, expect, it } from 'bun:test'
import type { Feature } from 'geojson'
import { makeChannels, queueRemoval } from './channels'

const point = (id: string): Feature => ({
  type: 'Feature',
  id,
  properties: {},
  geometry: { type: 'Point', coordinates: [13.3, 52.6] },
})

describe('queueRemoval', () => {
  it('drops a queued copy of the feature, so the same update does not add it back', () => {
    const { vertices } = makeChannels({
      areas: 'a',
      lines: 'l',
      points: 'p',
      vertices: 'v',
    })
    // the moving node of a line being drawn, queued on the last pointer move while an update was in flight
    vertices.queue = [point('n-9'), point('n-8')]
    queueRemoval(vertices, 'n-9')
    expect(vertices.queue.map((f) => f.id)).toEqual(['n-8'])
    expect(vertices.removals).toEqual(['n-9'])
    expect(vertices.dirty).toBe(true)
  })
})
