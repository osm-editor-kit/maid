import { describe, expect, it } from 'bun:test'
import { wayStepOf } from './step-key.ts'

const key = (
  k: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  target: null,
  ...mods,
})

describe('wayStepOf', () => {
  it('steps back with Ctrl+← and on with Ctrl+→', () => {
    expect(wayStepOf(key('ArrowLeft', { ctrlKey: true }))).toBe(-1)
    expect(wayStepOf(key('ArrowRight', { ctrlKey: true }))).toBe(1)
  })

  it('leaves the arrows alone without Ctrl or with another modifier: they pan and turn the map', () => {
    expect(wayStepOf(key('ArrowLeft'))).toBeUndefined()
    expect(wayStepOf(key('ArrowLeft', { shiftKey: true }))).toBeUndefined()
    expect(wayStepOf(key('ArrowLeft', { ctrlKey: true, shiftKey: true }))).toBeUndefined()
    expect(wayStepOf(key('ArrowRight', { ctrlKey: true, metaKey: true }))).toBeUndefined()
    expect(wayStepOf(key('ArrowUp', { ctrlKey: true }))).toBeUndefined()
  })
})
