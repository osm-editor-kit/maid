import './extension-points.ts'

export { BottomSheet } from './BottomSheet.tsx'
export { ContextMenu, type MenuItem } from './ContextMenu.tsx'
export { DetailsBox, type MenuDetails } from './DetailsBox.tsx'
export { Dock, type DockTab } from './Dock.tsx'
export { openDockView } from './dock-request.ts'
export { requestFlyout, useFlyoutRequest } from './open-request.ts'
export { PalettePanel } from './palette/PalettePanel.tsx'
export { paletteActions, usePaletteOpen, usePaletteRecents } from './palette/palette-store.ts'
export { paletteGroups, type PaletteGroup } from './palette/rank.ts'
export type { PaletteEntry, PaletteScope, PaletteSource } from './palette/types.ts'
export {
  clearPhotoTarget,
  getPhotoTarget,
  setPhotoTarget,
  showPhotoById,
  usePhotoShowRequest,
  usePhotoTarget,
  type PhotoTarget,
} from './photo-target.ts'
export {
  readRelationMemberMarks,
  setRelationMemberMarks,
  useRelationMemberMarks,
  type RelationMemberMarks,
  type RemovedMemberMark,
} from './member-marks.ts'
export { Flyout } from './Flyout.tsx'
export { CopyButton, copyText } from './CopyButton.tsx'
export { PencilSlashIcon } from './PencilSlashIcon.tsx'
export { autoFocusFields } from './auto-focus.ts'
export { Dialog } from './Dialog.tsx'
export { TagDiff } from './TagDiff.tsx'
export { serializeTags } from './sheet/clipboard.ts'
export {
  InfoPopover,
  referenceTag,
  wikiTitleOf,
  wikiUrl,
  type Reference,
  type ReferenceInfo,
  type ReferenceLoader,
} from './InfoPopover.tsx'
export { FilterPanel } from './FilterPanel.tsx'
export { filterLabel } from './filter-label.ts'
export { MapDisplayChoice } from './MapDisplayChoice.tsx'
export { chooseDisplay } from './display.ts'
export { FadeSlideIn, UI_SPRING } from './motion.tsx'
export { lazyChunksPending, lazyComponent, PANEL_FALLBACK, preloadLazyComponents } from './lazy.tsx'
export { fitMiniMap, type LonLat, type MiniMapBox, type MiniMapFrame } from './mini-map.ts'
export type {
  DockView,
  DockViewProps,
  InspectorSection,
  InspectorSectionProps,
  TopBarPanel,
  PanelSwitchState,
  AccountMenuItem,
  ChangesetContribution,
  InspectorFieldType,
} from './extension-points.ts'
export { InspectorSections } from './InspectorSections.tsx'
export * from './inspector/index.ts'
export {
  RELATION_CHOSEN,
  RELATION_HEADING,
  RELATION_ICON,
  RELATION_ICON_OPEN,
  RELATION_OPEN_ROW,
  RELATION_SURFACE,
} from './relation-tone.ts'
export { RelationIcon } from './RelationIcon.tsx'
export {
  TASKS_CARD,
  TASKS_FOOTER,
  TASKS_MENU_ITEM,
  TASKS_OPEN_HEADING,
  TASKS_OPEN_PANEL,
  TASKS_QUOTE,
  TASKS_SURFACE,
  TASKS_TAB,
  TASKS_TAB_SELECTED,
  TASKS_TEXT,
} from './tasks-tone.ts'
export {
  MAPROULETTE_BUTTON,
  MAPROULETTE_BUTTON_SECONDARY,
  MAPROULETTE_CARD,
  MAPROULETTE_FOOTER,
  MAPROULETTE_OPEN_HEADING,
  MAPROULETTE_OPEN_PANEL,
  MAPROULETTE_QUOTE,
  MAPROULETTE_SURFACE,
  MAPROULETTE_TAB,
  MAPROULETTE_TAB_SELECTED,
  MAPROULETTE_TEXT,
  MAPROULETTE_TOPBAR,
} from './maproulette-tone.ts'
export { ControlButton, ControlGroup, MapControls } from './MapControls.tsx'
export { CommandBar, type CommandItem } from './CommandBar.tsx'
export { ResizeHandle } from './ResizeHandle.tsx'
export { DisclosureChevron } from './DisclosureChevron.tsx'
export { Shell } from './Shell.tsx'
export {
  Sidebar,
  SidebarBody,
  SidebarDisclosure,
  SidebarEmpty,
  SidebarHeader,
  SidebarSection,
  stackedHeadingsCover,
  useStackedHeadings,
} from './Sidebar.tsx'
export {
  DRAWN_GEOMETRIES,
  drawableGeometries,
  favouriteModifierLabel,
  favouritesFor,
  findFavouriteByNumber,
  isDrawnGeometry,
  setFavouriteNumber,
  type DrawnGeometry,
  type Favourite,
  type FavouriteEntry,
  type FavouriteTexts,
  type GeometryNames,
} from './favourites.ts'
export { FavouritesPanel } from './FavouritesPanel.tsx'
export { FavouriteNumberField } from './FavouriteNumberField.tsx'
export { AreaIcon, GeometryIcon, LineIcon } from './GeometryIcons.tsx'
export { setBearing, setPitch, useBearing, usePitch } from './bearing.ts'
export {
  onWayHeadingWanted,
  setWayHeading,
  useWayHeading,
  wayHeadingWanted,
} from './way-heading.ts'
export {
  getSettings,
  loadStoredSettings,
  settingsActions,
  subscribeToSettings,
  suggestedFavourites,
  useSettingsActions,
  useStoredFavourites,
  useStoredLang,
  useStoredServer,
  useStoredShown,
  useStoredTheme,
  type Server,
  type Settings,
  type SuggestedFavourite,
  type Theme,
} from './settings.ts'
export { initTheme, useAppliedTheme, useThemeInEffect } from './theme.ts'
export { ThemeSwitch } from './ThemeSwitch.tsx'
export {
  SegmentedControl,
  ToolButton,
  ToolGroup,
  toolButtonClass,
  toolButtonTone,
  type SegmentedOption,
} from './Toolbar.tsx'
export { DraftInput, useDraft } from './inspector/fields/DraftInput.tsx'
export { FieldSubRow } from './inspector/fields/SubRow.tsx'
export { revealFieldKey } from './inspector/reveal-row.ts'
/** The "i" of a field's title line: the look a control's own "i" for a sub key takes */
export {
  ACTION_BUTTON as FIELD_ACTION_BUTTON,
  INFO_BUTTON as FIELD_INFO_BUTTON,
} from './inspector/fields/Row.tsx'
/** The class of a single-line text input, as the inspector's fields and the modules use it */
export {
  CHIP as FIELD_CHIP,
  CHIP_BUTTON as FIELD_CHIP_BUTTON,
  CHIP_BOX as FIELD_CHIP_BOX,
  HINT as FIELD_HINT,
  INPUT as INPUT_CLASS,
  LABEL as FIELD_LABEL,
  OPTION as FIELD_OPTION,
  OPTION_DEFAULT as FIELD_OPTION_DEFAULT,
  OPTION_ICON as FIELD_OPTION_ICON,
  OPTION_GROUP as FIELD_OPTION_GROUP,
  OPTION_UNSET as FIELD_OPTION_UNSET,
  ROW_BUTTON as FIELD_ROW_BUTTON,
  tagChangeOf,
  writeEdits,
  type FieldTagEdit,
} from './inspector/fields/shared.ts'
export {
  hasVariant,
  mixedOf,
  tagVariants,
  type TagVariant,
} from './inspector/fields/mixed-logic.ts'
export { Brand, TopBar } from './TopBar.tsx'
export { DirectionIcon, type DirectionIconShape } from './DirectionIcon.tsx'
export { Time } from './Time.tsx'
export {
  absoluteTime,
  browserTimeZone,
  parseTime,
  preferRelative,
  relativeTime,
  type TimeValue,
} from './time.ts'
export { InfoTip } from './InfoTip.tsx'
export { Tooltip, TooltipGroup } from './Tooltip.tsx'
export { formatModifiers, formatShortcut, isApplePlatform, keyName } from './shortcut-label.ts'
export type { TooltipHint } from './tooltip-group.ts'
export { errorText, notify, Toaster, type NotifyOptions } from './Toast.tsx'
export { useResizable } from './useResizable.ts'
export { breakpoints, useBreakpoint, type Breakpoint } from './useBreakpoint.ts'
export { PLAIN_INPUT } from './plain-input.ts'
export { SuggestTextarea } from './SuggestTextarea.tsx'
export { Sheet } from './sheet/Sheet.tsx'
export { SuggestList } from './sheet/SuggestList.tsx'
export {
  CopyTagsButton,
  TagSheet,
  TagViewButton,
  type TagSheetProps,
  type TagView,
} from './sheet/tags/TagSheet.tsx'
export {
  compareSideKeys,
  SIDE_GROUPS,
  type SideGroup,
  sidePlaceOf,
  tagDiff,
} from './sheet/tags/tag-sides.ts'
export type { TagSheetChange } from './sheet/tags/tag-combined.ts'
export {
  sourceValueSuggestions,
  TAG_SUGGEST_DELAY_MS,
  type TagSuggestSource,
} from './sheet/tags/tag-suggest.ts'
export type {
  CellRef,
  CellValue,
  PasteReport,
  SheetBatch,
  SheetCellData,
  SheetChange,
  SheetClipboard,
  SheetColumn,
  SheetProps,
  SheetRow,
  SheetSuggestion,
} from './sheet/types.ts'
export { WikiContext } from './inspector/fields/wiki-context.ts'
export { createWikiSource, type WikiSource } from './inspector/fields/wiki-service.ts'
export {
  fillMustache,
  Markdown,
  parseMarkdown,
  type Block as MarkdownBlock,
  type Inline as MarkdownInline,
  type MarkdownContext,
  type OnOsmRef,
} from './Markdown.tsx'
export { isSecondClick, switchStep, type SwitchStep } from './panel-switch.ts'
export {
  CHANGE_CELL_CLASS,
  DIFFERENT_CELL_CLASS,
  DIFFERENT_TEXT_CLASS,
  DIFFERENT_TEXT_ON_PLAIN_CLASS,
} from './diff-colours.ts'
