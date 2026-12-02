import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { ReactElement } from 'react'
import * as server from 'react-dom/server'
import { DisclosureChevron } from './DisclosureChevron.tsx'

const renderToStaticMarkup = server.renderToStaticMarkup as (node: ReactElement) => string
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

describe('DisclosureChevron (docs/design/disclosures.md)', () => {
  it('points left while closed and turns down when open, hidden from assistive tech', () => {
    const closed = renderToStaticMarkup(<DisclosureChevron open={false} />)
    const open = renderToStaticMarkup(<DisclosureChevron open />)
    expect(closed).toContain('aria-hidden="true"')
    expect(closed).toContain('data-disclosure-chevron="closed"')
    expect(closed).not.toContain('-rotate-90')
    expect(open).toContain('data-disclosure-chevron="open"')
    expect(open).toContain('-rotate-90')
    // the same left-pointing path in both states: only the rotation differs
    const path = (html: string) => /<path[^>]*d="([^"]+)"/.exec(html)?.[1]
    expect(path(open)).toBe(path(closed))
  })

  it('turns without motion when the system asks for less, in light and dark', () => {
    const html = renderToStaticMarkup(<DisclosureChevron open />)
    expect(html).toContain('motion-reduce:transition-none')
    expect(html).toContain('text-zinc-500')
    expect(html).toContain('dark:text-zinc-400')
  })

  it('a caller can size it without losing the rotation', () => {
    const html = renderToStaticMarkup(<DisclosureChevron open className="size-3.5" />)
    expect(html).toContain('size-3.5')
    expect(html).not.toContain('size-4')
    expect(html).toContain('-rotate-90')
  })

  it('no source draws a disclosure the old ways (▸ ▾ characters, a chevron turned up or right)', () => {
    const offenders: string[] = []
    const glob = new Bun.Glob('{packages,apps}/*/src/**/*.tsx')
    for (const file of glob.scanSync({ cwd: ROOT })) {
      if (file.includes('node_modules') || file.endsWith('.test.tsx')) continue
      if (file.endsWith('/DisclosureChevron.tsx')) continue
      const text = readFileSync(`${ROOT}${file}`, 'utf8')
      if (/['"`][▸▾▶▼]/.test(text)) offenders.push(`${file}: ▸/▾ character`)
      // a chevron icon that turns with the state: the turn belongs to DisclosureChevron alone
      if (/<Chevron(Up|Down|Right|Left)Icon[^>]*rotate-(90|180)/.test(text))
        offenders.push(`${file}: turning Chevron*Icon`)
    }
    expect(offenders).toEqual([])
  })

  it('the shell draws the same chevron on every <summary>', () => {
    const css = readFileSync(`${ROOT}packages/shell/src/styles.css`, 'utf8')
    const html = renderToStaticMarkup(<DisclosureChevron open={false} />)
    const d = /<path[^>]*d="([^"]+)"/.exec(html)?.[1] ?? ''
    expect(d).not.toBe('')
    expect(css).toContain(`d='${d}'`)
    expect(css).toMatch(
      /details\[open\]:not\(\.maplibregl-ctrl\)\) > summary::after \{\s*rotate: -90deg;/,
    )
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\) \{\s*:where\(details:not\(\.maplibregl-ctrl\)\) > summary::after \{\s*transition: none;/,
    )
    // MapLibre's attribution button is a summary with its own icon: it gets no chevron
    expect(css).not.toMatch(/^\s*summary(::after)? \{/m)
  })
})
