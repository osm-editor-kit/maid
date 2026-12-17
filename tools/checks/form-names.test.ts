/**
 * Every form field of the interface has an `id` or a `name`, its own or PLAIN_INPUT's (packages/ui/src/plain-input.ts):
 * a browser reports each one without (Chrome's Issues panel, Tobias 2026-12-17: 258 of them). Reads the source.
 */
import { expect, test } from 'bun:test'
import { Glob } from 'bun'

const ROOT = new URL('../../', import.meta.url).pathname

/** The opening tag that starts at `from`: up to the `>` that is not inside a `{…}` */
function openingTag(source: string, from: number) {
  let depth = 0
  for (let i = from; i < source.length; i++) {
    const c = source[i]
    if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '>' && depth === 0) return source.slice(from, i)
  }
  return source.slice(from)
}

/** The tag's attributes only, without what stands inside `{…}` */
function attributes(tag: string) {
  let depth = 0
  let out = ''
  for (const c of tag) {
    if (c === '}') depth--
    if (depth === 0) out += c
    if (c === '{') depth++
  }
  return out
}

test('every input, select and textarea has an id or a name', async () => {
  const without: string[] = []
  let count = 0
  for (const file of new Glob('{packages,apps}/*/src/**/*.tsx').scanSync(ROOT)) {
    const source = await Bun.file(ROOT + file).text()
    // an element, not the word in a comment (`<textarea>`)
    for (const match of source.matchAll(/(?<!`)<(input|select|textarea)\b/g)) {
      count++
      const tag = openingTag(source, match.index)
      if (/\s(id|name)=/.test(attributes(tag)) || tag.includes('{...PLAIN_INPUT}')) continue
      without.push(`${file}:${source.slice(0, match.index).split('\n').length}`)
    }
  }
  expect(count).toBeGreaterThan(50)
  expect(without).toEqual([])
})
