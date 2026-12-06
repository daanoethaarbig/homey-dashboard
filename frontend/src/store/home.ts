import { create } from 'zustand'
import type { ZoneInfo } from '../api/types'
import { api } from '../api/rest'
import { buildTree, emptyPrefs, type HomePrefs, type ZoneTree } from '../lib/zoneTree'

const PREFS_KEY = 'homeydash.home'

function readPrefs(): HomePrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<HomePrefs> | null
    return { hidden: Array.isArray(p?.hidden) ? p.hidden : [], order: p?.order && typeof p.order === 'object' ? p.order : {} }
  } catch { return emptyPrefs }
}

interface HomeState {
  zones: ZoneInfo[] | null
  tree: ZoneTree | null
  error: string | null
  /** Hidden items and order: per tablet, stored in this browser only. */
  prefs: HomePrefs
  loadZones: (force?: boolean) => Promise<void>
  setPrefs: (prefs: HomePrefs) => void
}

export const useHome = create<HomeState>((set, get) => ({
  zones: null,
  tree: null,
  error: null,
  prefs: readPrefs(),
  loadZones: async (force) => {
    if (get().zones && !force) return
    try {
      const zones = await api.zones()
      set({ zones, tree: buildTree(zones), error: null })
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },
  setPrefs: (prefs) => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch { /* private mode */ }
    set({ prefs })
  },
}))
