import { describe, expect, test } from 'bun:test'
import { filterExpression, filterText, parseFilterText } from './filter.ts'

describe('the filter of a layer as text', () => {
  test('one value, several, and any', () => {
    expect(parseFilterText('class=main')).toEqual({ key: 'class', values: ['main'] })
    expect(parseFilterText(' class = main | side|')).toEqual({
      key: 'class',
      values: ['main', 'side'],
    })
    expect(parseFilterText('class')).toEqual({ key: 'class', values: [] })
    expect(parseFilterText('class=*')).toEqual({ key: 'class', values: [] })
    // only the first = separates
    expect(parseFilterText('a=b=c')).toEqual({ key: 'a', values: ['b=c'] })
  })

  test('an empty text is no filter, and one without a name is an error', () => {
    expect(parseFilterText('  ')).toBeUndefined()
    expect(parseFilterText('=main')).toBeNull()
  })

  test('the text comes back as it was', () => {
    for (const text of ['class', 'class=main', 'class=main|side']) {
      const filter = parseFilterText(text)
      expect(filter ? filterText(filter) : '').toBe(text)
    }
  })

  test('any value is a property that is there', () => {
    expect(filterExpression({ key: 'class', values: [] }) as unknown).toEqual([
      '!=',
      ['to-string', ['get', 'class']],
      '',
    ])
  })
})
