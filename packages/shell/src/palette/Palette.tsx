import { MagnifyingGlassIcon, MapPinIcon } from '@heroicons/react/20/solid'
import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { m } from '@osm-editor-kit/maid-i18n'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import {
  paletteActions,
  paletteGroups,
  PalettePanel,
  usePaletteRecents,
  type PaletteEntry,
  type PaletteScope,
  type PaletteSource,
} from '@osm-editor-kit/maid-ui'
import { useEffect, useReducer, useState } from 'react'
import { PresetIcon } from '../components/PresetIcon'
import { useFavouriteEntries } from '../favourites'
import { useSearchActions } from '../search/flyout'
import { findOnMap, goToLabel, useGoTo } from '../search/go-to'
import { parseSearch } from '../search/parse'
import { useSelection } from '../selection'
import { useEngine, usePresets, useShell } from '../shell-context'
import { useShellCommands } from './commands'
import { useFilterEntries } from './filters'
import { typeEntries } from './types'

/** In everything, each heading lists at most this many matches: the next heading stays in view */
const PER_GROUP = 6

/**
 * The palette's content, mounted while it is open: it reads the commands, the filters, the feature types, the features
 * on the map and the modules' sources (`palette.source`), and ranks them together (rank.ts in maid-ui).
 */
export function Palette() {
  const { editor } = useShell()
  const { ids } = useSelection()
  const recents = usePaletteRecents()
  const favourites = useFavouriteEntries()
  // the types appear when the presets arrive
  usePresets()
  const [scope, setScope] = useState<string | null>(null)
  const commands = useShellCommands().map(withSwitchWords)
  const filters = useFilterEntries()
  const modules = useSourceEntries()
  const objectsOf = useObjectEntries()
  const { open: openSearch } = useSearchActions()
  const typesOf = useEngine(
    (e) => (text: string, alike: boolean) =>
      typeEntries({ editor, engine: e }, text, ids, favourites, recents, alike),
  )

  const groupsOf = (raw: string, within: string | null) => {
    const text = raw.trim()
    if (within === 'commands') return paletteGroups([...commands, ...modules], text, { all: true })
    if (within === 'filters') return paletteGroups(filters, text, { all: true })
    if (within === 'types') return paletteGroups(typesOf(text, true), text, { all: true })
    if (within === 'objects') return paletteGroups(objectsOf(text), text, { all: true })
    const groups = paletteGroups(
      // the first letter alone fits hundreds of types and features
      [
        ...commands,
        ...modules,
        ...(text.length === 1 ? [] : typesOf(text, false)),
        ...objectsOf(text),
        ...filters,
      ],
      text,
      { recents, recentLabel: m.palette_recent(), perGroup: PER_GROUP },
    )
    if (text === '') return groups
    const places: PaletteEntry = {
      id: 'places',
      group: { id: 'places', label: m.search_group_places() },
      label: m.palette_search_places({ text }),
      icon: <MagnifyingGlassIcon />,
      run: () => openSearch(text),
    }
    return [...groups, { ...places.group, entries: [places] }]
  }

  return (
    <PalettePanel
      scopes={scopes()}
      groupsOf={groupsOf}
      note={(text, within) =>
        within === 'objects' && text.length < 2 ? m.palette_scope_objects_note() : undefined
      }
      scope={scope}
      onScope={setScope}
      onClose={() => paletteActions.setOpen(false)}
      onRun={(entry) => {
        // what is about one place or one text is not a command to repeat
        if (entry.group.id !== 'places' && entry.group.id !== 'objects') {
          paletteActions.remember(entry.id)
        }
        entry.run()
      }}
    />
  )
}

/** "wireframe off", "mapillary aus": the words for a switch find it, whatever its state (the row says it) */
const withSwitchWords = (entry: PaletteEntry): PaletteEntry =>
  entry.switch
    ? {
        ...entry,
        keywords: [
          ...(entry.keywords ?? []),
          m.palette_on(),
          m.palette_off(),
          'on',
          'off',
          'toggle',
        ],
      }
    : entry

/** A function, so that the texts are read in the language of the moment */
function scopes(): PaletteScope[] {
  return [
    {
      id: 'commands',
      prefix: '>',
      label: m.palette_scope_commands(),
      placeholder: m.palette_scope_commands_hint(),
    },
    {
      id: 'types',
      prefix: '+',
      label: m.palette_scope_types(),
      placeholder: m.palette_scope_types_hint(),
    },
    {
      id: 'objects',
      prefix: '@',
      label: m.palette_scope_objects(),
      placeholder: m.palette_scope_objects_hint(),
    },
    {
      id: 'filters',
      prefix: '#',
      label: m.palette_scope_filters(),
      placeholder: m.palette_scope_filters_hint(),
    },
  ]
}

/**
 * What a text names on the map: coordinates, OSM ids (loaded first when they are not there), features by their name or
 * ref. The text is a keyword, since it is what was found by.
 */
function useObjectEntries() {
  const goTo = useGoTo()
  const row = (entry: Omit<PaletteEntry, 'group'>, text: string): PaletteEntry => ({
    keywords: [text],
    group: { id: 'objects', label: m.palette_scope_objects() },
    ...entry,
  })
  return useEngine((engine) => (text: string): PaletteEntry[] => {
    if (text === '') return []
    const { positions, ids } = parseSearch(text)
    return [
      ...positions.map((position, index) =>
        row(
          {
            id: `position:${index}`,
            label: goToLabel(position),
            icon: <MapPinIcon />,
            run: () => goTo.position(position),
          },
          text,
        ),
      ),
      ...ids.map(({ id }) => {
        const known = engine.entity(id)
        return row(
          {
            id: `object:${id}`,
            label: known
              ? known.tags.name
                ? `${id}, ${known.tags.name}`
                : id
              : m.search_object_not_loaded({ id }),
            detail: known?.preset?.name,
            icon: iconOf(engine, id),
            run: () => (known ? goTo.object(id) : goTo.load(id)),
          },
          text,
        )
      }),
      ...findOnMap(engine, text).map((hit) =>
        row(
          {
            id: `object:${hit.id}`,
            label: hit.label,
            detail: hit.preset,
            icon: iconOf(engine, hit.id),
            weight: 1,
            preview: (on) => engine.setHover(on ? hit.id : null),
            run: () => goTo.object(hit.id),
          },
          text,
        ),
      ),
    ]
  })
}

function iconOf(engine: MaidEngine, id: string) {
  const icon = engine.entity(id)?.preset?.icon
  return icon ? <PresetIcon icon={icon} className="size-5 fill-current" /> : <MapPinIcon />
}

/** The entries of the modules' sources, read again when a source changes */
function useSourceEntries(): PaletteEntry[] {
  const { editor } = useShell()
  const sources = useExtensionPoint(editor, 'palette.source')
  const [serial, changed] = useReducer((count: number) => count + 1, 0)
  useEffect(
    function followSources() {
      const stops = sources.map((source) => {
        source.opened?.()
        return source.subscribe?.(() => changed())
      })
      return () => stops.forEach((stop) => stop?.())
    },
    [sources],
  )
  return readSources(sources, serial)
}

/** `_serial` is what tells the React Compiler that the answer of a source changes (see useEngine) */
function readSources(sources: readonly PaletteSource[], _serial: number): PaletteEntry[] {
  return sources.flatMap((source) => source.entries()).map(withSwitchWords)
}
