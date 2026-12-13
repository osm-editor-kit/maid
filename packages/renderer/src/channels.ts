// The sources the engine feeds to MapLibre, and the update channel of each: a queue of features and removals, and whether an update is in flight.
// One channel per source and tier (base, live, select); the engine sends them with its flush.
import type { Feature } from 'geojson'
import type { SourceName } from './build'
import { featureId } from './feature-id'

export const SOURCE_NAMES: SourceName[] = ['areas', 'lines', 'points', 'vertices']

export type Channel = {
  name: SourceName
  sourceId: string
  queue: Feature[]
  removals: string[]
  busy: boolean
  dirty: boolean
}

export function makeChannels(ids: Record<SourceName, string>) {
  const channel = (name: SourceName): Channel => ({
    name,
    sourceId: ids[name],
    queue: [],
    removals: [],
    busy: false,
    dirty: false,
  })
  return {
    areas: channel('areas'),
    lines: channel('lines'),
    points: channel('points'),
    vertices: channel('vertices'),
  }
}

/**
 * Takes a feature out of a channel: a copy of it still waiting in the queue goes too. MapLibre's `updateData` applies
 * the removals before the additions, so a queued copy sent in the same update would bring the feature straight back,
 * drawn on the map with no entity behind it (the moving node of a line being drawn, left where the pointer was when
 * the line was finished).
 */
export function queueRemoval(channel: Channel, id: string) {
  channel.queue = channel.queue.filter((f) => featureId(f) !== id)
  channel.removals.push(id)
  channel.dirty = true
}
