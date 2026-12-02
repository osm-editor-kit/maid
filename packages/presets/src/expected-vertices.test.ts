import { describe, expect, it } from 'bun:test'
import { boostExpected, browseOf, EXPECTED_TO_SHOW, expectedOf } from './browse.ts'
import { createPresets } from './presets.ts'
import type { Preset, PresetData } from './types.ts'

// The schema's `related.expectedVertices` (id-tagging-schema SCHEMA.md): the vertex presets a line or area preset
// expects on its nodes. Maid lists them in the type picker of a vertex (Mapache issue 14).
const vertex = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  tags: { test: name },
  geometry: ['vertex'],
  ...extra,
})

const data: PresetData = {
  presets: {
    'power/line': {
      name: 'Power line',
      tags: { power: 'line' },
      geometry: ['line'],
      related: {
        expectedVertices: ['power/tower', 'power/pole', 'no/such', 'test/hidden', 'test/point'],
      },
    },
    'power/minor_line': {
      name: 'Minor line',
      tags: { power: 'minor_line' },
      geometry: ['line'],
      related: { expectedVertices: ['power/pole', 'test/lamp'] },
    },
    'power/cable': {
      name: 'Cable',
      tags: { power: 'cable' },
      geometry: ['line'],
      // a reference takes the other preset's list in its place
      related: { expectedVertices: ['{power/line}', 'test/joint', 'power/pole'] },
    },
    'test/cycle_a': {
      name: 'A',
      tags: { test: 'a' },
      geometry: ['line'],
      related: { expectedVertices: ['{test/cycle_b}', 'test/lamp'] },
    },
    'test/cycle_b': {
      name: 'B',
      tags: { test: 'b' },
      geometry: ['line'],
      related: { expectedVertices: ['{test/cycle_a}'] },
    },
    'test/plain': { name: 'Plain', tags: { test: 'plain' }, geometry: ['line'] },
    'power/tower': vertex('Tower', { terms: ['pylon'] }),
    'power/pole': vertex('Pole'),
    'test/lamp': vertex('Lamp'),
    'test/joint': vertex('Joint'),
    'test/us': vertex('US only', { locationSet: { include: ['us'] } }),
    'test/hidden': vertex('Hidden', { searchable: false }),
    'test/point': { name: 'Point only', tags: { test: 'point' }, geometry: ['point'] },
    'test/tram': vertex('Tram stop'),
  },
  fields: {},
  translations: {},
}

const presets = createPresets(data)
const get = (id: string) => presets.preset(id) as Preset
const ids = (list: readonly Preset[]) => list.map((preset) => preset.id)

describe('expectedVertices on a preset', () => {
  it('keeps the listed ids that are presets, in order', () => {
    expect(get('power/line').expectedVertices).toEqual([
      'power/tower',
      'power/pole',
      'test/hidden',
      'test/point',
    ])
  })

  it('resolves a {preset} reference in place, each id once', () => {
    expect(get('power/cable').expectedVertices).toEqual([
      'power/tower',
      'power/pole',
      'test/hidden',
      'test/point',
      'test/joint',
    ])
  })

  it('gives nothing for a cycle, and keeps what is listed besides', () => {
    expect(get('test/cycle_a').expectedVertices).toEqual(['test/lamp'])
  })

  it('is absent on a preset without the list', () => {
    expect(get('test/plain').expectedVertices).toBeUndefined()
  })
})

describe('expectedOf', () => {
  it('lists the vertex presets of one parent in its order, without hidden ones and ones not for vertices', () => {
    expect(ids(expectedOf(presets, [get('power/line')]))).toEqual(['power/tower', 'power/pole'])
  })

  it('puts first what more parents list, then by the best place', () => {
    // pole: both parents; tower: line place 0; lamp: minor_line place 1
    expect(ids(expectedOf(presets, [get('power/line'), get('power/minor_line')]))).toEqual([
      'power/pole',
      'power/tower',
      'test/lamp',
    ])
  })

  it('counts a parent given twice once', () => {
    // counted twice, the lamp would come before the tower
    expect(
      ids(
        expectedOf(presets, [get('power/minor_line'), get('power/minor_line'), get('power/line')]),
      ),
    ).toEqual(['power/pole', 'power/tower', 'test/lamp'])
  })

  it('is empty without parents or with parents that expect nothing', () => {
    expect(expectedOf(presets, [])).toEqual([])
    expect(expectedOf(presets, [get('test/plain')])).toEqual([])
  })

  it('leaves out presets whose location set does not hold', () => {
    const local = createPresets({
      ...data,
      presets: {
        ...data.presets,
        'test/road': {
          name: 'Road',
          tags: { test: 'road' },
          geometry: ['line'],
          related: { expectedVertices: ['test/us', 'test/lamp'] },
        },
      },
    })
    const road = local.preset('test/road') as Preset
    expect(ids(expectedOf(local, [road], [10, 51]))).toEqual(['test/lamp'])
    expect(ids(expectedOf(local, [road], [-98.5, 39.8]))).toEqual(['test/us', 'test/lamp'])
  })
})

describe('browseOf with parents', () => {
  it('lists the expected presets for a vertex', () => {
    expect(ids(browseOf(presets, ['vertex'], undefined, [get('power/line')]).expected)).toEqual([
      'power/tower',
      'power/pole',
    ])
  })

  it('lists none for other geometries or without parents', () => {
    expect(browseOf(presets, ['point'], undefined, [get('power/line')]).expected).toEqual([])
    expect(browseOf(presets, ['vertex']).expected).toEqual([])
  })

  it('shows at most EXPECTED_TO_SHOW', () => {
    const many = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`test/v${i}`, vertex(`V${i}`)]),
    )
    const local = createPresets({
      ...data,
      presets: {
        ...data.presets,
        ...many,
        'test/long': {
          name: 'Long',
          tags: { test: 'long' },
          geometry: ['line'],
          related: { expectedVertices: Object.keys(many) },
        },
      },
    })
    const found = browseOf(local, ['vertex'], undefined, [
      local.preset('test/long') as Preset,
    ]).expected
    expect(found).toHaveLength(EXPECTED_TO_SHOW)
    expect(found[0]?.id).toBe('test/v0')
  })
})

describe('boostExpected', () => {
  const fallback: Preset = { ...get('test/lamp'), id: 'vertex', tags: {} }
  const found = [get('test/tram'), get('test/lamp'), get('power/tower'), fallback]

  it('lifts the expected presets to the top in the search order and keeps the fallback last', () => {
    expect(ids(boostExpected(found, [get('power/tower'), get('test/lamp')]))).toEqual([
      'test/lamp',
      'power/tower',
      'test/tram',
      'vertex',
    ])
  })

  it('cuts to the limit with the fallback in it', () => {
    expect(ids(boostExpected(found, [get('power/tower')], 2))).toEqual(['power/tower', 'vertex'])
  })

  it('changes nothing without expected presets', () => {
    expect(ids(boostExpected(found, []))).toEqual(ids(found))
  })

  it('finds an expected preset by a term (typing a pylon finds the tower first)', () => {
    const result = boostExpected(
      presets.search('p', 'vertex', 400),
      expectedOf(presets, [get('power/line')]),
      50,
    )
    expect(result[0]?.id).toBe('power/pole')
    expect(ids(result).slice(0, 2)).toEqual(['power/pole', 'power/tower'])
  })
})
