/**
 * A request to open one flyout of the top bar from elsewhere (the palette): a panel of a module (`panel:<id>`), the filters,
 * the save form, the account. The flyout keeps its own open state; this only carries the request, numbered so that the
 * same one can be asked for again.
 */
import { useEffect, useEffectEvent } from 'react'
import { create } from 'zustand'

type OpenRequest = { id: string; serial: number }

const useOpenRequestStore = create<{ request?: OpenRequest }>(() => ({}))

/** Asks the flyout with this id to open */
export function requestFlyout(id: string) {
  useOpenRequestStore.setState((state) => ({
    request: { id, serial: (state.request?.serial ?? 0) + 1 },
  }))
}

/** Calls `open` at each request for this id, not for one made before the component was there */
export function useFlyoutRequest(id: string, open: () => void) {
  const onRequest = useEffectEvent(open)
  useEffect(
    function followRequests() {
      return useOpenRequestStore.subscribe(({ request }, previous) => {
        if (request?.id === id && request !== previous.request) onRequest()
      })
    },
    [id],
  )
}
