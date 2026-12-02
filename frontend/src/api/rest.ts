import type {
  AppSettings, CalendarResult, GeoResult, HomeyNotification, HomeyVariable, InsightLog, InsightPoint, Weather,
  CapValue, Dashboard, DeviceInfo, FlowInfo, LayoutItem, MoodInfo, Page, StateSnapshot, Widget, WidgetConfig, WidgetType,
} from './types'
import { useEditorPin } from '../store/editorPin'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const pin = useEditorPin.getState().pin
  if (pin) headers['X-Editor-Pin'] = pin

  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!res.ok) {
    let msg = res.statusText
    try {
      const text = await res.text()
      try {
        const j = JSON.parse(text)
        msg = j.detail ?? j.error ?? j.title ?? text
      } catch { msg = text || msg }
    } catch { /* ignore */ }
    if (res.status === 401) useEditorPin.getState().clear()
    throw new ApiError(res.status, msg)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  // dashboards & pages
  dashboards: () => request<Dashboard[]>('GET', '/api/dashboards'),
  createDashboard: (name: string) => request<Dashboard>('POST', '/api/dashboards', { name }),
  updateDashboard: (id: number, name: string, sortOrder: number) =>
    request<Dashboard>('PUT', `/api/dashboards/${id}`, { name, sortOrder }),
  deleteDashboard: (id: number) => request<void>('DELETE', `/api/dashboards/${id}`),

  page: (id: number) => request<Page>('GET', `/api/pages/${id}`),
  createPage: (dashboardId: number, name: string) => request<Page>('POST', '/api/pages', { dashboardId, name }),
  updatePage: (id: number, name: string, sortOrder: number, columns: number) =>
    request<Page>('PUT', `/api/pages/${id}`, { name, sortOrder, columns }),
  deletePage: (id: number) => request<void>('DELETE', `/api/pages/${id}`),
  saveLayout: (pageId: number, items: LayoutItem[]) => request<void>('PUT', `/api/pages/${pageId}/layout`, items),

  // widgets
  createWidget: (w: { pageId: number; type: WidgetType; x: number; y: number; w: number; h: number; title: string; config: WidgetConfig }) =>
    request<Widget>('POST', '/api/widgets', w),
  updateWidget: (id: number, title: string, config: WidgetConfig) =>
    request<Widget>('PUT', `/api/widgets/${id}`, { title, config }),
  deleteWidget: (id: number) => request<void>('DELETE', `/api/widgets/${id}`),

  // homey
  devices: () => request<DeviceInfo[]>('GET', '/api/homey/devices'),
  flows: () => request<FlowInfo[]>('GET', '/api/homey/flows'),
  moods: () => request<MoodInfo[]>('GET', '/api/homey/moods'),
  state: () => request<StateSnapshot>('GET', '/api/homey/state'),
  setCapability: (deviceId: string, capability: string, value: CapValue) =>
    request<void>('PUT', `/api/homey/devices/${encodeURIComponent(deviceId)}/capabilities/${encodeURIComponent(capability)}`, { value }),
  triggerFlow: (flowId: string, advanced: boolean) =>
    request<void>('POST', `/api/homey/flows/${encodeURIComponent(flowId)}/trigger?advanced=${advanced}`),
  activateMood: (moodId: string) => request<void>('POST', `/api/homey/moods/${encodeURIComponent(moodId)}/activate`),

  // cameras (go2rtc)
  cameras: () => request<{ configured: boolean; baseUrl: string | null; streams: string[]; error: string | null }>('GET', '/api/cameras'),

  // insights, notifications, variables
  insightLogs: () => request<InsightLog[]>('GET', '/api/homey/insights'),
  insightEntries: (uri: string, id: string, resolution: string) =>
    request<InsightPoint[]>('GET', `/api/homey/insights/entries?uri=${encodeURIComponent(uri)}&id=${encodeURIComponent(id)}&resolution=${resolution}`),
  notifications: (take: number) => request<HomeyNotification[]>('GET', `/api/homey/notifications?take=${take}`),
  variables: () => request<HomeyVariable[]>('GET', '/api/homey/variables'),
  setVariable: (id: string, value: CapValue) => request<void>('PUT', `/api/homey/variables/${encodeURIComponent(id)}`, { value }),

  // display: settings, weather, calendar, photos
  settings: () => request<AppSettings>('GET', '/api/settings'),
  saveSettings: (s: AppSettings) => request<AppSettings>('PUT', '/api/settings', s),
  weather: () => request<Weather | undefined>('GET', '/api/weather'),
  geocode: (q: string) => request<GeoResult[]>('GET', `/api/weather/geocode?q=${encodeURIComponent(q)}`),
  calendar: (days: number) => request<CalendarResult>('GET', `/api/calendar?days=${days}`),
  photos: () => request<string[]>('GET', '/api/photos'),

  /** Download the export with the editor PIN, so private calendar links are included. */
  downloadExport: async () => {
    const pin = useEditorPin.getState().pin
    const res = await fetch('/api/config/export', { headers: pin ? { 'X-Editor-Pin': pin } : {} })
    if (!res.ok) throw new ApiError(res.status, res.statusText)
    const name = /filename=([^;]+)/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'homeydash.json'
    const url = URL.createObjectURL(await res.blob())
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    a.click()
    URL.revokeObjectURL(url)
  },

  // config
  editorInfo: () => request<{ pinRequired: boolean }>('GET', '/api/config/editor'),
  verifyPin: () => request<void>('POST', '/api/config/editor/verify'),
  importConfig: (json: unknown) => request<void>('POST', '/api/config/import', json),
}
