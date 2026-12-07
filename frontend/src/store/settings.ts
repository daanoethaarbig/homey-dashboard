import { create } from 'zustand'
import type { AppSettings } from '../api/types'
import { api } from '../api/rest'

const KIOSK_KEY = 'homeydash.kiosk'

function readKiosk(): boolean {
  try { return localStorage.getItem(KIOSK_KEY) === '1' } catch { return false }
}

interface SettingsState {
  settings: AppSettings | null
  /** At least one Google Agenda calendar is connected and switched on. */
  googleConnected: boolean
  /** At least one Outlook calendar is connected and switched on. */
  microsoftConnected: boolean
  /** This browser is a wall/table screen: screensaver, night mode and pop-ups are active here. */
  kiosk: boolean
  load: () => Promise<void>
  setKiosk: (on: boolean) => void
}

export const useSettings = create<SettingsState>((set) => ({
  settings: null,
  googleConnected: false,
  microsoftConnected: false,
  kiosk: readKiosk(),
  load: async () => {
    try { set({ settings: await api.settings() }) } catch { /* keep previous */ }
    try { set({ googleConnected: (await api.googleConnected()).connected }) } catch { /* keep previous */ }
    try { set({ microsoftConnected: (await api.microsoftConnected()).connected }) } catch { /* keep previous */ }
  },
  setKiosk: (kiosk) => {
    try { localStorage.setItem(KIOSK_KEY, kiosk ? '1' : '0') } catch { /* private mode */ }
    set({ kiosk })
  },
}))

/** "22:30" → minutes since midnight */
const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }

/** True when `now` falls between start and end (handles ranges over midnight). */
export function inTimeRange(now: Date, start: string, end: string) {
  const n = now.getHours() * 60 + now.getMinutes()
  const s = toMinutes(start), e = toMinutes(end)
  return s <= e ? n >= s && n < e : n >= s || n < e
}

/** Any calendar to show: iCal links from the settings or a connected Google or Outlook account. */
export const useHasCalendars = () =>
  useSettings((s) => (s.settings?.calendars.length ?? 0) > 0 || s.googleConnected || s.microsoftConnected)
