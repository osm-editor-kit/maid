import { describe, expect, it } from 'bun:test'
import { createImageryStore } from './imagery-store.ts'
import { imageryPalette } from './palette.ts'
import { NONE } from './url.ts'

const listing = (id: string, overlay = false) => ({
  id,
  name: `Name ${id}`,
  category: 'photo',
  best: false,
  overlay,
  minzoom: 0,
  worldwide: false,
})

describe('imageryPalette', () => {
  it('lists none at first, and the backgrounds of the view after it opened, without overlays', async () => {
    const store = createImageryStore(null)
    store.getState().actions.setView({ bounds: [13, 52, 13.1, 52.1], zoom: 16 })
    const source = imageryPalette(store, async () => ({
      items: [listing('a'), listing('overlay', true)] as never,
    }))
    let told = 0
    source.subscribe?.(() => told++)
    expect(source.entries().map((entry) => entry.id)).toEqual(['imagery:none'])
    source.opened?.()
    await Promise.resolve()
    await Promise.resolve()
    expect(told).toBe(1)
    expect(source.entries().map((entry) => entry.id)).toEqual(['imagery:none', 'imagery:a'])
  })

  it('asks for the chosen background, and offers the one before it', () => {
    const store = createImageryStore(null)
    const { actions } = store.getState()
    const source = imageryPalette(store)
    actions.setShown({ background: 'a', overlays: [] })
    source
      .entries()
      .find((entry) => entry.id === 'imagery:none')
      ?.run()
    expect(store.getState().request?.background).toBe(NONE)
    // what the map layer does with the request
    actions.rememberBackground(NONE)
    actions.setShown({ background: NONE, overlays: [] })
    const previous = source.entries().find((entry) => entry.id === 'imagery:previous')
    expect(previous?.detail).toBe('a')
    previous?.run()
    expect(store.getState().request?.background).toBe('a')
  })
})
