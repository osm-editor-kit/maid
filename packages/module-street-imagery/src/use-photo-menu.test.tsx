import { describe, expect, it } from 'bun:test'
import type { ReactElement } from 'react'
import * as server from 'react-dom/server'
import { PhotoKeyRow } from './use-photo-menu.tsx'
import { photoUseOptions } from './use-photo.ts'
import { shiftAfter } from './use-shift-held.ts'

const render = server.renderToStaticMarkup as (node: ReactElement) => string

/** The row of `mapillary` for photo 42, with the key as `shiftKey` of the last event says */
function row(value: string | undefined, event: { type: string; shiftKey?: boolean }) {
  const option = photoUseOptions({
    photoId: '42',
    provider: 'mapillary',
    tags: { mapillary: value },
    activeKey: null,
  })[0]
  if (!option) throw new Error('no option')
  const ignore = () => {}
  return render(
    <PhotoKeyRow
      option={option}
      replace={shiftAfter(event)}
      onUse={ignore}
      onShow={ignore}
      onHide={ignore}
    />,
  )
}

const down = { type: 'keydown', shiftKey: true }

describe('the label of a key while Shift is held', () => {
  it('says how many photos a click replaces, and no longer after the key is let go', () => {
    expect(row('7', { type: 'keydown', shiftKey: false })).not.toContain('replaces')
    expect(row('7', down)).toContain('replaces 1 photo<')
    expect(row('7;8;42', down)).toContain('replaces 2 photos<')
    expect(row('7', { type: 'keyup', shiftKey: false })).not.toContain('replaces')
  })

  it('goes back when the window loses the focus, and follows the pointer after that', () => {
    expect(row('7', { type: 'blur' })).not.toContain('replaces')
    expect(row('7', { type: 'pointermove', shiftKey: true })).toContain('replaces')
  })

  it('stays as it is where nothing is replaced', () => {
    expect(row(undefined, down)).toBe(row(undefined, { type: 'keyup', shiftKey: false }))
  })

  it('says that the photo is the only one already, and is not a choice then', () => {
    expect(row('42', down)).toContain('already the only photo')
    expect(row('42', down)).toContain('aria-disabled="true"')
  })
})
