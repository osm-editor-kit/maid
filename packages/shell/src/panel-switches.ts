/**
 * The switches of the top bar's panels (`TopBarPanel.switch`: photos on, notes shown), for the palette. A switch is a
 * component that gives its state to its button; the button reports it here while there is something to switch.
 */
import type { PanelSwitchState } from '@osm-editor-kit/maid-ui'
import { create } from 'zustand'

type Switches = Readonly<Record<string, Required<PanelSwitchState>>>

const usePanelSwitchStore = create<{ switches: Switches }>(() => ({ switches: {} }))

/** The switches by the id of their panel */
export const usePanelSwitches = () => usePanelSwitchStore((state) => state.switches)

export const panelSwitchActions = {
  set: (id: string, state: Required<PanelSwitchState>) =>
    usePanelSwitchStore.setState(({ switches }) => ({ switches: { ...switches, [id]: state } })),
  remove: (id: string) =>
    usePanelSwitchStore.setState(({ switches }) => {
      const { [id]: _removed, ...rest } = switches
      return { switches: rest }
    }),
}
