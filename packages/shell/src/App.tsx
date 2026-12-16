import { m } from '@osm-editor-kit/maid-i18n'
import { Brand, Shell, Toaster, TopBar, useRelationMemberMarks } from '@osm-editor-kit/maid-ui'
import { NuqsAdapter } from 'nuqs/adapters/react'
import { useEffect, useState } from 'react'
import { MapProvider } from 'react-map-gl/maplibre'
import { BottomDock } from './components/BottomDock'
import { FetchPauses } from './components/FetchPauses'
import { FilterButton } from './components/FilterButton'
import { InspectorSlot } from './components/InspectorSlot'
import { MapNotices } from './components/MapNotices'
import { MapView } from './components/MapView'
import { ModeButtons } from './components/ModeButtons'
import { RelationBar } from './components/RelationBar'
import { RelationColumnSlot } from './components/RelationColumnSlot'
import { RestorePrompt } from './components/RestorePrompt'
import { SaveButton } from './components/SaveButton'
import { SearchButton } from './components/SearchButton'
import { TopBarPanels } from './components/TopBarPanels'
import { UndoRedo } from './components/UndoRedo'
import { UserButton } from './components/UserButton'
import { ZoomControls } from './components/ZoomControls'
import { openRelationActions, useOpenRelationId } from './modules/relations-open-store'
import { PaletteButton, PaletteSlot } from './palette/PaletteSlot'
import { useSelection } from './selection'
import { useShell } from './shell-context'
import { useDisplayUrl } from './url/display'
import { useOpenRelationUrl } from './url/open-relation'
import { useShortcuts } from './useShortcuts'

function Editor() {
  const { brand, beta, config } = useShell()
  useShortcuts()
  useDisplayUrl()
  // On a phone the inspector is a sheet: it opens when something is selected and can be closed
  const { param, ids } = useSelection()
  // the open relation beside the inspector, while something is selected
  const openRelation = useOpenRelationId()
  useOpenRelationUrl(ids)
  // a module that marks a relation's members (the reroute) shows them in the column: it opens on that relation
  const marked = useRelationMemberMarks()?.relationId
  useEffect(() => {
    if (marked) openRelationActions.open(marked)
  }, [marked])
  const [sheet, setSheet] = useState({ open: false, selection: param })
  // on a phone the sheet opens only by its button (Tobias, 2026-10-29): a tap on the map selects, and the map stays in
  // view. A selection keeps the sheet as it is; clearing it closes the sheet.
  if (sheet.selection !== param) setSheet({ open: sheet.open && Boolean(param), selection: param })
  // `ui=0` leaves only the map, for screenshots and measurements of the map alone
  if (!config.ui) {
    return (
      <Shell>
        <MapView />
      </Shell>
    )
  }
  return (
    <Shell
      topBar={
        <TopBar
          start={
            <Brand
              {...brand}
              beta={
                beta
                  ? { label: m.brand_beta(), description: m.brand_beta_description(), href: beta }
                  : undefined
              }
            />
          }
          center={
            <>
              <ModeButtons />
              <UndoRedo />
            </>
          }
          end={
            <>
              <PaletteButton />
              <SearchButton />
              <TopBarPanels />
              <FilterButton />
              <SaveButton />
              <UserButton />
            </>
          }
        />
      }
      sidebar={<InspectorSlot />}
      sidebarStart={
        openRelation && ids.length > 0 ? <RelationColumnSlot id={openRelation} /> : undefined
      }
      sheetOpen={sheet.open}
      onSheetOpenChange={(open) => setSheet({ open, selection: param })}
      dock={<BottomDock />}
    >
      <MapView />
      <MapNotices />
      <RelationBar />
      <ZoomControls />
      <RestorePrompt />
      <PaletteSlot />
    </Shell>
  )
}

export function App() {
  const { editor } = useShell()
  return (
    <NuqsAdapter>
      <MapProvider>
        <Editor />
        <Toaster />
        <FetchPauses source={editor.fetchPauses} />
      </MapProvider>
    </NuqsAdapter>
  )
}
