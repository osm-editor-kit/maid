import { describe, expect, it } from 'bun:test'
import { isArea, tagClasses } from './classes'
import { resolveWayStyle } from './resolve'
import { isStreetArea, streetAreaLook } from './street-areas'

describe('street areas (area:highway)', () => {
  it('are areas, as in iD', () => {
    expect(isArea({ 'area:highway': 'primary', junction: 'yes' }, true)).toBe(true)
  })

  it('get only the plain fill from iD, which is why Maid has its own look', () => {
    const style = resolveWayStyle(tagClasses({ 'area:highway': 'primary' }), 'area')
    expect(style.fill).toBe('rgba(255, 255, 255, 0.3)')
  })

  it('are any area:highway value but no', () => {
    expect(isStreetArea({ 'area:highway': 'primary' })).toBe(true)
    expect(isStreetArea({ 'area:highway': 'traffic_island' })).toBe(true)
    expect(isStreetArea({ highway: 'primary' })).toBe(false)
    expect(isStreetArea({ 'area:highway': 'no' })).toBe(false)
  })

  it('draw a grey outline and a light grey fill, the same for every kind', () => {
    const look = { stroke: 'rgb(150, 150, 150)', fill: 'rgba(150, 150, 150, 0.2)' }
    expect(streetAreaLook({ 'area:highway': 'primary' })).toEqual(look)
    expect(streetAreaLook({ 'area:highway': 'footway' })).toEqual(look)
    expect(streetAreaLook({ 'area:highway': 'cycleway' })).toEqual(look)
    expect(streetAreaLook({ building: 'yes' })).toBeUndefined()
  })
})
