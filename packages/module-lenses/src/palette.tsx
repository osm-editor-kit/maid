import { SwatchIcon } from '@heroicons/react/20/solid'
import type { PaletteEntry, PaletteSource } from '@osm-editor-kit/maid-ui'
import { lensChoice, listedLenses } from './lens-store.ts'
import { m } from './messages.ts'

/** The map styles in the command palette: Maid standard and every lens, the one on the map marked */
export const lensPalette: PaletteSource = {
  id: 'lenses',
  subscribe: lensChoice.subscribe,
  entries: () => {
    const active = lensChoice.getActiveId()
    const entry = (id: string | null, label: string): PaletteEntry => ({
      id: `lenses:${id ?? 'none'}`,
      group: { id: 'lenses', label: m.lenses_map_style() },
      label,
      keywords: [m.lenses_map_style(), m.lenses_map_style({}, { locale: 'en' }), 'lens', id ?? ''],
      icon: <SwatchIcon />,
      on: active === id,
      stays: true,
      run: () => lensChoice.setActive(id),
    })
    return [
      entry(null, m.lenses_maid_standard()),
      ...listedLenses().map((lens) => entry(lens.id, lens.name)),
    ]
  },
}
