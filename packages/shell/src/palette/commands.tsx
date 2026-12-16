/**
 * The shell's own rows of the palette: what can be done with the selection, the add modes, the edits, what can be opened,
 * the map and the settings. Each keeps its English name as a keyword, so a text of a tutorial finds it in every language.
 */
import {
  AdjustmentsHorizontalIcon,
  ArrowRightEndOnRectangleIcon,
  ArrowRightStartOnRectangleIcon,
  ArrowsPointingInIcon,
  ArrowUpIcon,
  ArrowUpTrayIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ComputerDesktopIcon,
  FunnelIcon,
  HashtagIcon,
  LanguageIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  MapPinIcon,
  MoonIcon,
  PencilSquareIcon,
  PlusIcon,
  RectangleGroupIcon,
  SunIcon,
  TableCellsIcon,
  UserCircleIcon,
  XMarkIcon,
} from '@heroicons/react/20/solid'
import { isAutomated } from '@osm-editor-kit/maid-core'
import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { getLocale, LANGUAGE_NAMES, LOCALES, m } from '@osm-editor-kit/maid-i18n'
import type { MapDisplay } from '@osm-editor-kit/maid-renderer'
import {
  AreaIcon,
  chooseDisplay,
  copyText,
  formatShortcut,
  isApplePlatform,
  LineIcon,
  notify,
  openDockView,
  requestFlyout,
  type PaletteEntry,
  type Theme,
} from '@osm-editor-kit/maid-ui'
import type { ReactNode } from 'react'
import { useAuth } from '../auth'
import { pasteAt } from '../clipboard'
import { useEditCommands } from '../commands'
import { chooseLanguage } from '../components/LanguageSelect'
import { useDockViews } from '../dock-views'
import { areaToolKeys, isMenuTool } from '../drawing'
import { followActions, useFollowWanted } from '../location-store'
import { usePanelSwitches } from '../panel-switches'
import { modKey } from '../platform'
import { useSearchActions } from '../search/flyout'
import { useSelection } from '../selection'
import { useEngine, useShell } from '../shell-context'
import { useThemeSetting } from '../url/state'

const EN = { locale: 'en' } as const

/** A row without its group: `section` gives every row of a list the same one */
type Row = Omit<PaletteEntry, 'group'>

const section = (id: string, label: string, rows: readonly (Row | false)[]): PaletteEntry[] =>
  rows.flatMap((row) => (row ? [{ ...row, group: { id, label } }] : []))

/** Every command of the shell, in the order the empty palette lists them */
export function useShellCommands(): PaletteEntry[] {
  const selection = useSelectionCommands()
  const add = useAddCommands()
  const edits = useEditsCommands()
  const open = useOpenCommands()
  const map = useMapCommands()
  const settings = useSettingsCommands()
  return [...selection, ...add, ...edits, ...open, ...map, ...settings]
}

/** The commands of the edit menu, each target of one (`submenu`) as a row of its own, and what the selection is good for */
function useSelectionCommands(): PaletteEntry[] {
  const { engine } = useShell()
  const { ids, select } = useSelection()
  const commands = useEditCommands()
  if (ids.length === 0) return []
  const rows = commands.flatMap((command): Row[] => {
    const base = { icon: command.icon, shortcut: command.shortcut }
    if (command.submenu && command.submenu.length > 0) {
      return command.submenu.map((choice) => ({
        ...base,
        id: `edit:${choice.id}`,
        label: `${command.label}: ${choice.label}`,
        keywords: [command.id],
        reason: choice.reason,
        preview: choice.preview,
        run: choice.run,
      }))
    }
    return [
      {
        ...base,
        id: `edit:${command.id}`,
        label: command.label,
        // the ids are English words: "reverse", "copy-tags"
        keywords: [command.id],
        reason: command.reason,
        preview: command.preview,
        run: command.run,
      },
    ]
  })
  return section('selection', m.palette_group_selection(), [
    {
      id: 'selection:type',
      label: m.palette_choose_type(),
      keywords: [m.palette_choose_type({}, EN), 'preset'],
      icon: <PencilSquareIcon />,
      opens: 'types',
      run: () => {},
    },
    ...rows,
    {
      id: 'selection:zoom',
      label: m.palette_zoom_selection(),
      keywords: [m.palette_zoom_selection({}, EN), 'center'],
      icon: <ArrowsPointingInIcon />,
      run: () => void engine.fitTo(ids),
    },
    {
      id: 'selection:copy-id',
      label: m.palette_copy_id(),
      keywords: [m.palette_copy_id({}, EN)],
      detail: ids.length === 1 ? ids[0] : undefined,
      icon: <HashtagIcon />,
      run: () => void copy(ids.join(',')),
    },
    {
      id: 'selection:clear',
      label: m.palette_deselect(),
      keywords: [m.palette_deselect({}, EN), 'deselect'],
      shortcut: 'Esc',
      icon: <XMarkIcon />,
      run: () => select(null),
    },
  ])
}

/** The add modes and the drawing tools of modules */
function useAddCommands(): PaletteEntry[] {
  const { editor, engine } = useShell()
  const { ids } = useSelection()
  const tools = useExtensionPoint(editor, 'draw.tool')
  const menuTools = tools.filter(isMenuTool)
  const underway = useEngine((e) => e.moduleMode?.id)
  return section('add', m.topbar_group_add(), [
    {
      id: 'add:type',
      label: m.palette_add_type(),
      keywords: [m.palette_add_type({}, EN), 'preset', 'new'],
      icon: <PlusIcon />,
      opens: 'types',
      // with a selection the types change it
      ...(ids.length > 0 ? { searchOnly: true } : {}),
      run: () => {},
    },
    {
      id: 'add:point',
      label: m.topbar_point(),
      keywords: [m.topbar_point({}, EN), m.topbar_group_add(), 'add', 'node'],
      shortcut: '1',
      icon: <MapPinIcon />,
      run: () => void engine.setMode('add-point'),
    },
    {
      id: 'add:line',
      label: m.topbar_line(),
      keywords: [m.topbar_line({}, EN), m.topbar_group_add(), 'add', 'draw', 'way'],
      shortcut: '2',
      icon: <LineIcon />,
      run: () => void engine.setMode('draw-line'),
    },
    {
      id: 'add:area',
      label: m.topbar_area(),
      keywords: [m.topbar_area({}, EN), m.topbar_group_add(), 'add', 'draw', 'polygon'],
      shortcut: '3',
      icon: <AreaIcon />,
      run: () => void engine.setMode('draw-area'),
    },
    ...tools.map((tool): Row => {
      const Icon = tool.icon
      return {
        id: `add:tool:${tool.id}`,
        label: tool.label(),
        keywords: [tool.id, m.topbar_group_add()],
        shortcut: isMenuTool(tool) ? areaToolKeys(menuTools.indexOf(tool)) : undefined,
        icon: Icon ? <Icon /> : <AreaIcon />,
        // under way it can be ended, as with its button
        reason: underway === tool.id ? undefined : tool.unavailable?.(ids),
        on: underway === tool.id ? true : undefined,
        run: () => {
          if (underway === tool.id) engine.exitModuleMode(tool.id)
          else tool.start(engine, ids)
        },
      }
    }),
  ])
}

/** Undo, redo, paste, save */
function useEditsCommands(): PaletteEntry[] {
  const { editor, engine } = useShell()
  const { select } = useSelection()
  const auth = useAuth()
  const { canUndo, canRedo, undoLabel, redoLabel } = useEngine((e) => e.undoState())
  const canPaste = useEngine((e) => e.canPaste)
  const hasChanges = useEngine(() => editor.history.hasChanges())
  return section('edits', m.palette_group_edits(), [
    {
      id: 'edits:undo',
      // says what it takes back, as the button's tooltip
      label: canUndo
        ? m.topbar_undo({ change: undoLabel ?? m.topbar_last_change() })
        : m.palette_undo(),
      keywords: [m.palette_undo({}, EN)],
      shortcut: modKey('Z'),
      icon: <ArrowUturnLeftIcon />,
      reason: canUndo ? undefined : m.topbar_nothing_to_undo(),
      searchOnly: !canUndo,
      stays: true,
      run: () => engine.undo(),
    },
    {
      id: 'edits:redo',
      label: canRedo
        ? m.topbar_redo({ change: redoLabel ?? m.topbar_last_change() })
        : m.palette_redo(),
      keywords: [m.palette_redo({}, EN)],
      shortcut: modKey('Z', true),
      icon: <ArrowUturnRightIcon />,
      reason: canRedo ? undefined : m.topbar_nothing_to_redo(),
      searchOnly: !canRedo,
      stays: true,
      run: () => engine.redo(),
    },
    canPaste && {
      id: 'edits:paste',
      label: m.paste_tags_submit(),
      keywords: [m.paste_tags_submit({}, EN)],
      shortcut: modKey('V'),
      icon: <RectangleGroupIcon />,
      run: () => {
        // in the middle of the view: the pointer is on the palette
        const centre = engine.map?.getCenter()
        if (centre) select(pasteAt(engine, centre.lng, centre.lat))
      },
    },
    {
      id: 'edits:save',
      label: m.topbar_save_edits(),
      keywords: [m.topbar_save_edits({}, EN), 'upload', 'changeset'],
      icon: <ArrowUpTrayIcon />,
      reason: !hasChanges
        ? m.topbar_nothing_to_save()
        : auth.user === undefined
          ? m.shell_save_blocked_login()
          : undefined,
      searchOnly: !hasChanges,
      run: () => requestFlyout('save'),
    },
  ])
}

/** The panels of the top bar, the views of the dock, the search, the filters, the account */
function useOpenCommands(): PaletteEntry[] {
  const { editor } = useShell()
  const { ids } = useSelection()
  const panels = useExtensionPoint(editor, 'topbar.panel')
  const views = useDockViews(ids)
  const { open: openSearch } = useSearchActions()
  return section('open', m.palette_group_open(), [
    {
      id: 'open:object',
      label: m.palette_find_object(),
      keywords: [m.palette_find_object({}, EN), 'find'],
      icon: <MagnifyingGlassIcon />,
      opens: 'objects',
      run: () => {},
    },
    {
      id: 'open:search',
      label: m.search_place_button(),
      keywords: [m.search_place_button({}, EN), m.search_button()],
      shortcut: modKey('F'),
      icon: <MagnifyingGlassIcon />,
      run: () => openSearch(),
    },
    ...panels.map((panel): Row => ({
      id: `open:panel:${panel.id}`,
      label: panel.label,
      keywords: [panel.id],
      shortcut: panel.shortcut && formatShortcut(panel.shortcut, isApplePlatform()),
      icon: panel.icon,
      run: () => requestFlyout(`panel:${panel.id}`),
    })),
    editor.filters.length > 0 && {
      id: 'open:filters',
      label: m.shell_filters(),
      keywords: [m.shell_filters({}, EN)],
      icon: <FunnelIcon />,
      run: () => requestFlyout('filters'),
    },
    ...views.map((view): Row => ({
      id: `open:view:${view.id}`,
      label: view.label,
      keywords: [view.id],
      icon: <TableCellsIcon />,
      run: () => openDockView(view.id),
    })),
    {
      id: 'open:account',
      label: m.topbar_account(),
      keywords: [m.topbar_account({}, EN), m.palette_group_settings()],
      icon: <UserCircleIcon />,
      run: () => requestFlyout('account'),
    },
  ])
}

/** What the map shows and where it is */
function useMapCommands(): PaletteEntry[] {
  const { editor, engine } = useShell()
  const panels = useExtensionPoint(editor, 'topbar.panel')
  const switches = usePanelSwitches()
  const display = useEngine((e) => e.display)
  const following = useFollowWanted()
  const toggleDisplay = (next: MapDisplay) =>
    chooseDisplay(engine, engine.display === next ? 'normal' : next)
  return section('map', m.palette_group_map(), [
    {
      id: 'map:wireframe',
      label: m.map_display_wireframe(),
      keywords: [m.map_display_wireframe({}, EN)],
      shortcut: 'W',
      icon: <AdjustmentsHorizontalIcon />,
      on: display === 'wireframe',
      switch: true,
      run: () => toggleDisplay('wireframe'),
    },
    {
      id: 'map:edits',
      label: m.map_display_edits(),
      keywords: [m.map_display_edits({}, EN)],
      shortcut: 'G',
      icon: <AdjustmentsHorizontalIcon />,
      on: display === 'edits',
      switch: true,
      run: () => toggleDisplay('edits'),
    },
    ...panels.flatMap((panel): Row[] => {
      const state = switches[panel.id]
      if (!state) return []
      return [
        {
          id: `map:switch:${panel.id}`,
          label: m.palette_panel_shown({ label: panel.label }),
          keywords: [panel.id, 'show'],
          icon: panel.icon,
          on: state.active,
          switch: true,
          run: state.toggle,
        },
      ]
    }),
    editor.filters.length > 0 && {
      id: 'map:filters',
      label: m.palette_set_filters(),
      keywords: [m.palette_set_filters({}, EN), 'hide', 'show'],
      icon: <FunnelIcon />,
      opens: 'filters',
      run: () => {},
    },
    {
      id: 'map:zoom-in',
      label: m.shell_zoom_in(),
      keywords: [m.shell_zoom_in({}, EN)],
      shortcut: '+',
      icon: <MagnifyingGlassPlusIcon />,
      stays: true,
      run: () => void engine.map?.zoomIn(),
    },
    {
      id: 'map:zoom-out',
      label: m.shell_zoom_out(),
      keywords: [m.shell_zoom_out({}, EN)],
      shortcut: '-',
      icon: <MagnifyingGlassMinusIcon />,
      stays: true,
      run: () => void engine.map?.zoomOut(),
    },
    {
      id: 'map:north',
      label: m.palette_north(),
      keywords: [m.palette_north({}, EN), 'rotate'],
      shortcut: 'N',
      icon: <ArrowUpIcon />,
      run: () => engine.resetNorth(),
    },
    !isAutomated() && {
      id: 'map:follow',
      label: m.search_follow_location(),
      keywords: [m.search_follow_location({}, EN), 'gps'],
      icon: <MapPinIcon />,
      on: following,
      switch: true,
      run: () => followActions.setWanted(!following),
    },
    {
      id: 'map:copy-link',
      label: m.palette_copy_link(),
      keywords: [m.palette_copy_link({}, EN), 'share', 'url'],
      icon: <LinkIcon />,
      run: () => void copy(location.href),
    },
  ])
}

/** The look, the language, the login */
function useSettingsCommands(): PaletteEntry[] {
  const { auth: authActions } = useShell()
  const auth = useAuth()
  const theme = useThemeSetting()
  const look = (value: Theme, label: string, english: string, icon: ReactNode): Row => ({
    id: `settings:theme:${value}`,
    label,
    keywords: [english, m.topbar_appearance(), 'theme'],
    icon,
    on: theme.value === value,
    stays: true,
    run: () => theme.choose(value),
  })
  return section('settings', m.palette_group_settings(), [
    look('light', m.ui_theme_light(), m.ui_theme_light({}, EN), <SunIcon />),
    look('dark', m.ui_theme_dark(), m.ui_theme_dark({}, EN), <MoonIcon />),
    look('system', m.ui_theme_system(), m.ui_theme_system({}, EN), <ComputerDesktopIcon />),
    ...LOCALES.map((locale): Row => ({
      id: `settings:language:${locale}`,
      label: m.palette_language({ language: LANGUAGE_NAMES[locale] }),
      keywords: [m.palette_language({ language: locale }, EN)],
      icon: <LanguageIcon />,
      on: getLocale() === locale,
      searchOnly: true,
      run: () => {
        if (getLocale() !== locale) chooseLanguage(locale)
      },
    })),
    auth.user === undefined
      ? {
          id: 'settings:log-in',
          label: m.topbar_log_in(),
          keywords: [m.topbar_log_in({}, EN)],
          icon: <ArrowRightEndOnRectangleIcon />,
          reason: auth.unavailable,
          run: () => void authActions.login(),
        }
      : {
          id: 'settings:log-out',
          label: m.shell_user_log_out(),
          keywords: [m.shell_user_log_out({}, EN)],
          detail: auth.user,
          icon: <ArrowRightStartOnRectangleIcon />,
          searchOnly: true,
          run: () => authActions.logout(),
        },
  ])
}

async function copy(text: string) {
  if (await copyText(text)) notify.done(m.ui_copy_done())
  else notify.failed(m.ui_copy_failed())
}
