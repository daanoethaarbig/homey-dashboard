import { create } from 'zustand'
import type { Dashboard } from '../api/types'
import { api } from '../api/rest'

interface DashboardsState {
  dashboards: Dashboard[] | null
  error: string | null
  load: () => Promise<void>
}

/** List of dashboards with their pages, used for routing (slug → id), the picker and NavTiles. */
export const useDashboards = create<DashboardsState>((set) => ({
  dashboards: null,
  error: null,
  load: async () => {
    try {
      set({ dashboards: await api.dashboards(), error: null })
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },
}))
