import type { Editor } from '@osm-editor-kit/maid-core'
import { switchStep, type PanelSwitchState } from '@osm-editor-kit/maid-ui'
import type { ReactNode } from 'react'
import { useShownPhotos } from './shown.ts'
import type { OverlayId } from './state.ts'
import { useLastProviders, useStreetImageryActions } from './street-imagery-store.ts'

const NONE: OverlayId[] = []

/**
 * What the double-click on the photos button does (panel-switch.ts): the layers on (photo providers, traffic signs) go
 * off and are remembered, and come back as they were. The photo kind, the dates and the colours are not touched, so
 * they are what the person had too.
 */
export function photoSwitchStep(shown: readonly OverlayId[], last: readonly OverlayId[]) {
  return switchStep<readonly OverlayId[]>(shown, last, (ids) => ids.length > 0, NONE)
}

/**
 * The photos button's switch (`TopBarPanel.switch`): on while a layer is on in the URL. Under automation the layers
 * request nothing, but the URL and the button still say what is on.
 */
export function PhotosSwitch(props: {
  editor: Editor
  children: (state: PanelSwitchState) => ReactNode
}) {
  const shown = useShownPhotos(false)
  const last = useLastProviders()
  const { setLastProviders } = useStreetImageryActions()
  const step = photoSwitchStep(shown.providers, last)
  const toggle = step
    ? () => {
        setLastProviders([...step.remember])
        // a choice of the person, as in the panel: the URL and the stored choice; switching off closes the open photo
        shown.chooseProviders([...step.next])
      }
    : undefined
  return props.children({ active: shown.providers.length > 0, toggle })
}
