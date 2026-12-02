import { describe, expect, it } from 'bun:test'
import { outcomeUnknown, unsureUpload } from './unsure-upload.ts'

describe('outcomeUnknown', () => {
  const cases: [string, unknown, boolean][] = [
    ['a network error: no answer', new TypeError('Failed to fetch'), true],
    ['an abort', new DOMException('The operation was aborted', 'AbortError'), true],
    [
      'an answer of the server',
      Object.assign(new Error('OSM API: Bad request'), { cause: 400 }),
      false,
    ],
    ['a conflict', Object.assign(new Error('OSM API: Version mismatch'), { cause: 409 }), false],
  ]
  for (const [name, error, expected] of cases)
    it(name, () => expect(outcomeUnknown(error)).toBe(expected))
})

describe('unsureUpload', () => {
  it('is marked, tells its listeners, and is cleared', () => {
    let calls = 0
    const stop = unsureUpload.subscribe(() => calls++)
    unsureUpload.mark()
    expect(unsureUpload.get()).toBe(true)
    unsureUpload.clear()
    expect(unsureUpload.get()).toBe(false)
    expect(calls).toBe(2)
    stop()
  })
})
