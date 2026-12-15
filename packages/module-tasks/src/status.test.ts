import { describe, expect, it } from 'bun:test'
import { listKeyOf } from './status.ts'

describe('listKeyOf', () => {
  it('gives 8 characters of base 36, the same every time', () => {
    for (const text of ['a', 'changeset-list-1', '', 'ü']) {
      expect(listKeyOf(text)).toMatch(/^[0-9a-z]{8}$/)
      expect(listKeyOf(text)).toBe(listKeyOf(text))
    }
    expect(listKeyOf('list-1')).not.toBe(listKeyOf('list-2'))
  })

  it('keeps the keys of entries this browser already holds', () => {
    // values of the first version: a change here would orphan the progress people saved
    expect(listKeyOf('a')).toBe('01r9wi7g')
    expect(listKeyOf('changeset-list-1')).toBe('01to9ons')
    expect(listKeyOf('')).toBe('00ztntfp')
    expect(listKeyOf('ü')).toBe('00xl30zf')
  })
})
