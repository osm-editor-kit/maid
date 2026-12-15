import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import type { ModuleStorage } from '@osm-editor-kit/maid-core'
import { orderHash, parseTaskFileText } from '@osm-editor-kit/maid-tasks'
import type { CachedFile, FileCache } from './local.ts'
import { progressKey, readProgress, writeLegacyMirror, writeStatusChanges } from './local.ts'
import { overviewStore, refreshKept } from './overview.ts'
import { listKeyOf } from './progress-codec.ts'

const text = readFileSync(
  new URL('../../../fixtures/tasks/small.tasks.geojson', import.meta.url),
  'utf8',
)

function memoryStorage(): ModuleStorage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

function memoryCache(files: CachedFile[]): FileCache {
  return {
    save: async () => {},
    load: async (listKey) => files.find((file) => file.listKey === listKey),
    remove: async () => {},
    list: async () => files.map(({ text: _text, ...rest }) => rest),
  }
}

describe('refreshKept', () => {
  const parsed = parseTaskFileText(text)
  if (!parsed.ok) throw new Error('the fixture does not parse')
  const { file } = parsed
  const listKey = listKeyOf(file.maid_tasks.list_id)
  const total = file.features.length
  const cached: CachedFile = { listKey, title: 't', fileName: 'f.geojson', text, savedAt: 1 }

  test('reads each kept list with the tasks no longer open', async () => {
    const storage = memoryStorage()
    const statuses = file.features.map((_, index) =>
      index === 0 ? 'done' : index === 1 ? 'skipped' : 'open',
    ) as ('open' | 'done' | 'skipped')[]
    await writeLegacyMirror(storage, listKey, orderHash(file), { statuses })
    await refreshKept({ storage, cache: memoryCache([cached]) })
    expect(overviewStore.getState().kept[0]?.progress).toEqual({ handled: 2, total })
    // the start took the old entry over by task id, once
    expect(storage.getItem(progressKey(listKey))).not.toBeNull()
    expect(readProgress(storage, listKey).byId.size).toBe(2)
  })

  test('the take-over at the start runs once: a task set back to open stays open', async () => {
    const storage = memoryStorage()
    const statuses = file.features.map((_, index) => (index === 0 ? 'done' : 'open')) as (
      | 'open'
      | 'done'
    )[]
    await writeLegacyMirror(storage, listKey, orderHash(file), { statuses })
    const cache = memoryCache([cached])
    await refreshKept({ storage, cache })
    writeStatusChanges(storage, listKey, new Map([[file.features[0]!.properties.task_id, 'open']]))
    await refreshKept({ storage, cache })
    expect(overviewStore.getState().kept[0]?.progress).toEqual({ handled: 0, total })
  })

  test('counts every task open when no statuses were kept, none for a broken file', async () => {
    const broken: CachedFile = { ...cached, listKey: 'other', text: '{' }
    await refreshKept({ storage: memoryStorage(), cache: memoryCache([cached, broken]) })
    const [first, second] = overviewStore.getState().kept
    expect(first?.progress).toEqual({ handled: 0, total })
    expect(second?.progress).toBeUndefined()
  })
})
