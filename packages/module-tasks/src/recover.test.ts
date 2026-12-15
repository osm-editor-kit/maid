import { describe, expect, it } from 'bun:test'
import { parseTaskFile } from '@osm-editor-kit/maid-tasks'
import { tasksDoneInData } from './recover.ts'

function fileWith(options: object[], osm: string[] = ['way/1']) {
  const result = parseTaskFile({
    type: 'FeatureCollection',
    maid_tasks: { version: 1, list_id: 'l', title: 'T', description: '' },
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [13, 52] },
        properties: { task_id: 't', title: 'T', description: '', osm, options },
      },
    ],
  })
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.file
}

const removeSegregated = { id: 'r', label: 'Remove', remove: ['segregated'] }

describe('tasksDoneInData', () => {
  it('finds an open task whose tag option is in the tags of its feature', () => {
    const file = fileWith([removeSegregated])
    expect(tasksDoneInData(file, ['open'], () => ({ highway: 'cycleway' }))).toEqual([0])
    expect(tasksDoneInData(file, ['open'], () => ({ segregated: 'yes' }))).toEqual([])
  })

  it('leaves a task alone that is not open, not loaded, or has no feature', () => {
    const file = fileWith([removeSegregated])
    expect(tasksDoneInData(file, ['skipped'], () => ({}))).toEqual([])
    expect(tasksDoneInData(file, ['open'], () => undefined)).toEqual([])
    const noFeature = fileWith([removeSegregated], [])
    expect(tasksDoneInData(noFeature, ['open'], () => ({}))).toEqual([])
  })

  it('needs every feature of the option, and skips options with operations or other actions', () => {
    const two = fileWith([removeSegregated], ['way/1', 'way/2'])
    expect(
      tasksDoneInData(two, ['open'], (id): Record<string, string> =>
        id === 'w1' ? {} : { segregated: 'yes' },
      ),
    ).toEqual([])
    const withOps = fileWith([{ ...removeSegregated, operations: [{ op: 'reverse' }] }])
    expect(tasksDoneInData(withOps, ['open'], () => ({}))).toEqual([])
    const answer = fileWith([{ id: 'n', label: 'Fine', action: 'none' }])
    expect(tasksDoneInData(answer, ['open'], () => ({}))).toEqual([])
  })

  it('looks only at the candidates when given', () => {
    const file = fileWith([removeSegregated])
    expect(tasksDoneInData(file, ['open'], () => ({}), [])).toEqual([])
    expect(tasksDoneInData(file, ['open'], () => ({}), new Set([0]))).toEqual([0])
  })
})
