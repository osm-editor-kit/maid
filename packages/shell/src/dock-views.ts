import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import type { DockView } from '@osm-editor-kit/maid-ui'
import { useCallback, useSyncExternalStore } from 'react'
import { useShell } from './shell-context'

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

/** The dock's views that have something to show for this selection, in the order the modules added them */
export function useDockViews(selected: readonly string[]): DockView[] {
  const { editor } = useShell()
  const all = useExtensionPoint(editor, 'dock.view')
  const availableIds = useAvailableIds(all, selected)
    .split('\u0001')
    .map((entry) => entry.split('\u0000')[0])
  return all.filter((view) => availableIds.includes(view.id))
}
