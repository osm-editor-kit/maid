import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { gitVersion, versionOf } from './version.ts'

describe('versionOf', () => {
  it('is the date in Berlin and the short hash', () => {
    expect(versionOf('2026-12-19T10:15:00+01:00', 'a1b2c3d4e5f6')).toBe('2026-12-19-a1b2c3d')
  })

  it('takes the date in Berlin, also for a commit made elsewhere', () => {
    // 23:30 UTC on the 19th is 00:30 on the 20th in Berlin; 18:00 in New York on the 19th is midnight in Berlin
    expect(versionOf('2026-12-19T23:30:00Z', 'abcdef0')).toBe('2026-12-20-abcdef0')
    expect(versionOf('2026-12-19T17:59:00-05:00', 'abcdef0')).toBe('2026-12-19-abcdef0')
    expect(versionOf('2026-07-01T22:30:00Z', 'abcdef0')).toBe('2026-07-02-abcdef0')
  })

  it('refuses what is not a time or a hash', () => {
    expect(() => versionOf('yesterday', 'abcdef0')).toThrow('Not a time')
    expect(() => versionOf('2026-12-19T10:00:00Z', 'main')).toThrow('Not a commit hash')
  })
})

describe('gitVersion', () => {
  it('reads the checked-out commit', () => {
    expect(gitVersion(join(import.meta.dir, '../..'))).toMatch(/^\d{4}-\d{2}-\d{2}-[0-9a-f]{7}$/)
  })
})
