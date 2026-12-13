import { describe, expect, it } from 'bun:test'
import type { ReactElement } from 'react'
import * as server from 'react-dom/server'
import { WayTableColumnName } from './WayTableColumnName.tsx'

const renderToStaticMarkup = server.renderToStaticMarkup as (node: ReactElement) => string
const noop = () => {}
const column = { id: 'w-2', label: 'residential' }

describe('WayTableColumnName', () => {
  it('is a link that selects the way in the other columns', () => {
    const html = renderToStaticMarkup(
      <WayTableColumnName column={column} isReference={false} onSelect={noop} onHighlight={noop} />,
    )
    expect(html).toStartWith('<button')
    expect(html).toContain('hover:underline')
    expect(html).toContain('>residential</button>')
  })

  it('is plain text in the selected way’s column: selecting it again would do nothing', () => {
    const html = renderToStaticMarkup(
      <WayTableColumnName column={column} isReference onSelect={noop} onHighlight={noop} />,
    )
    expect(html).toStartWith('<span')
    expect(html).not.toContain('<button')
    expect(html).not.toContain('underline')
    expect(html).not.toContain('tabindex')
    expect(html).toContain('title="w-2"')
    expect(html).toContain('>residential</span>')
  })
})
