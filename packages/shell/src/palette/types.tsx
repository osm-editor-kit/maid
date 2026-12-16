import type { Editor } from '@osm-editor-kit/maid-core'
import { m } from '@osm-editor-kit/maid-i18n'
import {
  isCategoryRow,
  type Geometry,
  type Preset,
  type Presets,
} from '@osm-editor-kit/maid-presets'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import {
  formatShortcut,
  isApplePlatform,
  notify,
  type FavouriteEntry,
  type PaletteEntry,
} from '@osm-editor-kit/maid-ui'
import { refusalMessage } from '../components/multi-logic'
import { PresetIcon } from '../components/PresetIcon'
import { changeTypeMany, presetsForAll, startAdding } from '../favourites'

type Parts = { editor: Editor; engine: MaidEngine }

/** The geometries a feature is added with, in the order of the add buttons */
const DRAWN = ['point', 'line', 'area'] as const
/** Per geometry: the best of the search is enough for the list, and each one is a row to make */
const LIMIT = 20
const ADD = 'type:add:'

const geometryLabel = (geometry: Geometry) =>
  geometry === 'line' ? m.topbar_line() : geometry === 'area' ? m.topbar_area() : m.topbar_point()

/** Not the fallback that ends every search (a plain point, line, area): the add modes make that */
const isType = (preset: Preset) => Object.keys(preset.tags).length > 0

const keywordsOf = (preset: Preset, text: string, alike: boolean) => [
  preset.id,
  ...preset.aliases,
  ...preset.terms,
  ...(alike ? [text] : []),
]

const favouriteGroup = () => ({ id: 'favourites', label: m.picker_favourites() })

/** What the type picker lists before a search, the members of its categories in their place */
const defaultsOf = (presets: Presets, geometries: Geometry[]) =>
  presets.defaults(geometries).flatMap((row) => (isCategoryRow(row) ? row.members : [row]))

const iconOf = (preset: Preset) => <PresetIcon icon={preset.icon} className="size-5 fill-current" />

/**
 * The feature types for a text: with a selection they change its type, with none they start adding a feature. The
 * presets' own search says which fit. It also finds names that only look alike ("recht", "Resort"), for typos: in the
 * scope of the types (`alike`) the text is a keyword, so they stay; among the commands they would be noise, and Enter
 * would change the type of the selection to one, so only names, aliases and terms count there. Without a text: the
 * favourites first (those that fit the selection), what was added lately (`recents`), and the editor's defaults.
 */
export function typeEntries(
  parts: Parts,
  text: string,
  selected: readonly string[],
  favourites: readonly FavouriteEntry[],
  recents: readonly string[],
  alike: boolean,
): PaletteEntry[] {
  const { presets } = parts.editor
  if (!presets) return []
  return selected.length > 0
    ? changeEntries(parts, presets, text, selected, favourites, alike)
    : addEntries(parts, presets, text, favourites, recents, alike)
}

function addEntries(
  { editor, engine }: Parts,
  presets: Presets,
  text: string,
  favourites: readonly FavouriteEntry[],
  recents: readonly string[],
  alike: boolean,
): PaletteEntry[] {
  const centre = engine.map?.getCenter()
  const loc: [number, number] | undefined = centre && [centre.lng, centre.lat]
  const entry = (preset: Preset, geometry: Geometry, number?: string): PaletteEntry => ({
    id: `${ADD}${geometry}:${preset.id}`,
    group:
      number !== undefined && text === ''
        ? favouriteGroup()
        : { id: 'types', label: m.palette_group_add_type() },
    label: preset.name,
    detail: geometryLabel(geometry),
    keywords: keywordsOf(preset, text, alike),
    shortcut: number ? formatShortcut(`Alt+${number}`, isApplePlatform()) : undefined,
    icon: iconOf(preset),
    weight: 1,
    run: () => startAdding({ editor, engine }, preset, geometry),
  })
  const starred = favourites.map((each) => entry(each.preset, each.geometry, each.number))
  const recent = recents.flatMap((id) => {
    if (!id.startsWith(ADD)) return []
    const [geometry, ...rest] = id.slice(ADD.length).split(':')
    const preset = presets.preset(rest.join(':'))
    const drawn = DRAWN.find((each) => each === geometry)
    return preset && drawn ? [{ ...entry(preset, drawn), searchOnly: true }] : []
  })
  const found = DRAWN.flatMap((geometry) =>
    (text === '' ? defaultsOf(presets, [geometry]) : presets.search(text, geometry, LIMIT, loc))
      .filter(isType)
      .map((preset) => ({ ...entry(preset, geometry), searchOnly: true })),
  )
  return unique([...starred, ...recent, ...found])
}

function changeEntries(
  { editor, engine }: Parts,
  presets: Presets,
  text: string,
  selected: readonly string[],
  favourites: readonly FavouriteEntry[],
  alike: boolean,
): PaletteEntry[] {
  const entities = selected.flatMap((id) => engine.entity(id) ?? [])
  if (entities.length < selected.length) return []
  const geometries = [...new Set(entities.map((entity) => entity.geometry))]
  const first = selected[0]
  const found =
    text === ''
      ? defaultsOf(presets, geometries)
      : presetsForAll(
          presets,
          text,
          geometries,
          first === undefined ? undefined : engine.centreOf(first),
        )
  const reason = entities.some((entity) => entity.readOnly)
    ? m.shell_command_filter_protected()
    : undefined
  const entry = (preset: Preset, group: PaletteEntry['group'], number?: string): PaletteEntry => ({
    id: `type:change:${preset.id}`,
    group,
    label: preset.name,
    keywords: keywordsOf(preset, text, alike),
    shortcut: number ? formatShortcut(`Alt+${number}`, isApplePlatform()) : undefined,
    icon: iconOf(preset),
    on: entities.every((entity) => entity.preset?.id === preset.id),
    reason,
    searchOnly: true,
    weight: 1,
    run: () => {
      const result = changeTypeMany({ editor, engine }, selected, preset)
      if (!result.ok) notify.failed(refusalMessage(result))
    },
  })
  const starred =
    text === ''
      ? favourites
          .filter(({ preset }) => presets.matchAllGeometry(preset, geometries))
          .map(({ preset, geometry, number }) =>
            // the key of a favourite changes one feature, of the favourite's own geometry (startFavourite)
            entry(
              preset,
              favouriteGroup(),
              entities.length === 1 && geometry === geometries[0] ? number : undefined,
            ),
          )
      : []
  const group = { id: 'types', label: m.palette_group_change_type() }
  return unique([...starred, ...found.filter(isType).map((preset) => entry(preset, group))])
}

/** Each id once: the first one stays */
function unique(entries: readonly PaletteEntry[]): PaletteEntry[] {
  const seen = new Set<string>()
  return entries.filter((entry) => {
    if (seen.has(entry.id)) return false
    seen.add(entry.id)
    return true
  })
}
