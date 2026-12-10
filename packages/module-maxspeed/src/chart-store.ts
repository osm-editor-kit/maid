// Whether the week chart of the maxspeed field is shown. The person's choice, kept in this browser (moduleStorage):
// once opened it stays open on every way, once closed it stays closed (Tobias, 2026-12-08). Closed by default.
import { moduleStorage } from '@osm-editor-kit/maid-core'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

const useChartStore = create<{ open: boolean }>()(
  persist((): { open: boolean } => ({ open: false }), {
    name: 'maid-maxspeed-chart',
    storage: createJSONStorage(() => moduleStorage()),
  }),
)

export function useChartOpen() {
  return useChartStore((state) => state.open)
}

export const chartActions = {
  toggle() {
    useChartStore.setState((state) => ({ open: !state.open }))
  },
}
