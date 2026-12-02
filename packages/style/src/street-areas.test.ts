import { describe, expect, it } from 'bun:test'
import { isArea, tagClasses } from './classes'
import { resolveWayStyle } from './resolve'
import { streetAreaKind, streetAreaLook } from './street-areas'

describe('street areas (area:highway)', () => {
  it('are areas, as in iD', () => {
    expect(isArea({ 'area:highway': 'primary', junction: 'yes' }, true)).toBe(true)
  })

  it('get only the plain fill from iD, which is why Maid has its own look', () => {
    const style = resolveWayStyle(tagClasses({ 'area:highway': 'primary' }), 'area')
    expect(style.fill).toBe('rgba(255, 255, 255, 0.3)')
  })

  it('sort the values into kinds', () => {
    expect(streetAreaKind({ 'area:highway': 'primary' })).toBe('carriageway')
    expect(streetAreaKind({ 'area:highway': 'residential' })).toBe('carriageway')
    expect(streetAreaKind({ 'area:highway': 'cycleway' })).toBe('cycleway')
    expect(streetAreaKind({ 'area:highway': 'footway' })).toBe('footway')
    expect(streetAreaKind({ 'area:highway': 'traffic_island' })).toBe('other')
    expect(streetAreaKind({ highway: 'primary' })).toBeUndefined()
    expect(streetAreaKind({ 'area:highway': 'no' })).toBeUndefined()
  })

  it('draw an outline and a light fill of the same colour, as a building', () => {
    expect(streetAreaLook({ 'area:highway': 'primary' })).toEqual({
      stroke: 'rgb(150, 150, 160)',
      fill: 'rgba(150, 150, 160, 0.3)',
    })
    expect(streetAreaLook({ building: 'yes' })).toBeUndefined()
  })
})
