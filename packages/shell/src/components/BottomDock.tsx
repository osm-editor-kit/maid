import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import type { MapDisplay } from '@osm-editor-kit/maid-renderer'
import { chooseDisplay, Dock } from '@osm-editor-kit/maid-ui'
import type { DockView } from '@osm-editor-kit/maid-ui'
import { useCallback, useSyncExternalStore } from 'react'
import { useSelection } from '../selection'
import { useShell } from '../shell-context'
import { tagSuggestSourcesOf } from './tag-suggest-sources'

/**
 * The ids of the views that have something to show now (`DockView.available`), as one string, so it compares by value.
 * The labels go into it too: a label that counts something ("Task lists (3)") changes with the same notification.
 */
function useAvailableIds(views: readonly DockView[], selected: readonly string[]) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = views.flatMap((view) => {
        const stop = view.available?.subscribe?.(listener)
        return stop ? [stop] : []
      })
      return () => stops.forEach((stop) => stop())
    },
    [views],
  )
  const snapshot = useCallback(
    () =>
      views
        .filter((view) => view.available?.get({ selected }) ?? true)
        .map((view) => `${view.id}\u0000${view.label}`)
        .join('\u0001'),
    [views, selected],
  )
  return useSyncExternalStore(subscribe, snapshot)
}

/**
 * The dock under the map, closed at first: the views of modules that have something to show now (`dock.view`). With
 * none, there is no dock at all. The list of what is loaded ("Data") is gone (Tobias, 2026-10-23): nothing a mapper
 * needs.
 */
export function BottomDock() {
  const { editor, engine } = useShell()
  const all = useExtensionPoint(editor, 'dock.view')
  const { select, ids } = useSelection()
  const availableIds = useAvailableIds(all, ids)
    .split('\u0001')
    .map((entry) => entry.split('\u0000')[0])
  const views = all.filter((view) => availableIds.includes(view.id))
  // stable for as long as the engine is: a view memoises on these props
  // one feature gets the map's own hover, as in the sidebar's rows (relations-hover.ts, docs/design/map-highlights.md);
  // a relation or several features the violet `related` halo
  const highlight = useCallback(
    (ids: readonly string[] | null) => {
      const [only] = ids ?? []
      if (ids?.length === 1 && only !== undefined && only[0] !== 'r') {
        engine.setRelated(null)
        engine.setHover(only)
        return
      }
      engine.setHover(null)
      engine.setRelated(ids)
    },
    [engine],
  )
  const centerOn = useCallback((id: string) => void engine.centerOn(id), [engine])
  const readOnly = useCallback((id: string) => engine.isReadOnly(id), [engine])
  // what the map shows: a view can follow and set it (the way table's "Highlight changes" is the map's G)
  const display = useSyncExternalStore(engine.subscribe, () => engine.display)
  const setDisplay = useCallback((next: MapDisplay) => chooseDisplay(engine, next), [engine])
  // the Tags sheet's value suggestions, for a view that edits tags (the way table's cells)
  const tagSuggest = useCallback(
    (geometry: 'line' | 'area') => tagSuggestSourcesOf(editor)[geometry],
    [editor],
  )
  return (
    <Dock
      tabs={views.map((view) => ({
        id: view.id,
        label: view.label,
        ...(view.tone ? { tone: view.tone } : {}),
        content: (
          <view.component
            editor={editor}
            select={select}
            selected={ids}
            highlight={highlight}
            readOnly={readOnly}
            centerOn={centerOn}
            display={display}
            setDisplay={setDisplay}
            tagSuggest={tagSuggest}
          />
        ),
      }))}
    />
  )
}
