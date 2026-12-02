export type WidgetType =
  | 'Toggle' | 'Dimmer' | 'LightGroup' | 'Thermostat' | 'Sensor' | 'FlowButton' | 'MoodButton' | 'NavTile' | 'Camera'
  | 'Clock' | 'Weather' | 'Calendar' | 'Energy' | 'Notifications' | 'Media' | 'Timer' | 'Alarm' | 'Cover' | 'Slider' | 'Variable'

export type CapValue = boolean | number | string | null

export interface PageSummary { id: number; name: string; slug: string; sortOrder: number }
export interface Dashboard { id: number; name: string; slug: string; sortOrder: number; pages: PageSummary[] }

/** Type-specific settings. All fields optional; each widget reads what it needs. */
export interface WidgetConfig {
  icon?: string
  deviceId?: string
  deviceIds?: string[]     // LightGroup
  capability?: string
  flowId?: string
  advanced?: boolean
  moodId?: string
  stream?: string          // Camera: stream name in go2rtc
  showSeconds?: boolean    // Clock
  days?: number            // Calendar
  logUri?: string          // Energy: Homey Insights log
  logId?: string
  logTitle?: string
  units?: string
  resolution?: string
  count?: number           // Notifications
  variableId?: string      // Variable
  step?: number            // Variable (number)
  targetDashboard?: string // dashboard slug
  targetPage?: string      // page slug (optional: home page of the dashboard)
}

export interface Widget {
  id: number; pageId: number; type: WidgetType
  x: number; y: number; w: number; h: number
  title: string; config: WidgetConfig
}

export interface Page {
  id: number; dashboardId: number; name: string; slug: string; sortOrder: number
  columns: number; widgets: Widget[]
}

export interface CapabilityInfo {
  id: string; title: string; type: string; units: string | null
  min: number | null; max: number | null; step: number | null; decimals: number | null
  setable: boolean; getable: boolean; value: CapValue
}
export interface DeviceInfo {
  id: string; name: string; class: string | null; zoneId: string | null; zoneName: string | null
  available: boolean; capabilities: CapabilityInfo[]
}
export interface FlowInfo { id: string; name: string; advanced: boolean; enabled: boolean; triggerable: boolean }
export interface MoodInfo { id: string; name: string; zoneId: string | null }

export interface CapabilityChange { deviceId: string; capability: string; value: CapValue }
export interface StateSnapshot {
  online: boolean
  lastPoll: string | null
  devices: Record<string, Record<string, CapValue>>
}

export interface InsightLog { uri: string; id: string; title: string; ownerName: string | null; units: string | null; decimals: number | null }
export interface InsightPoint { t: string; v: number | null }
export interface HomeyNotification { id: string; excerpt: string; dateCreated: string | null; ownerName: string | null }
export interface HomeyVariable { id: string; name: string; type: 'boolean' | 'number' | 'string' | string; value: CapValue }

export interface PopupRule { id: string; name: string; deviceId: string; capability: string; stream: string; seconds: number; sound: boolean }
export interface AppSettings {
  screensaver: { enabled: boolean; idleMinutes: number; showPhotos: boolean; photoSeconds: number }
  nightMode: { enabled: boolean; start: string; end: string; brightness: number }
  weather: { latitude: number | null; longitude: number | null; locationName: string | null }
  calendars: { name: string; url: string; color: string }[]
  popups: PopupRule[]
}

export interface Weather {
  location: string | null
  current: { temperature: number; apparentTemperature: number; code: number; isDay: boolean; windSpeed: number; humidity: number }
  hourly: { time: string; temperature: number; code: number; precipitationProbability: number }[]
  daily: { date: string; code: number; max: number; min: number; precipitationProbability: number; sunrise: string; sunset: string }[]
}
export interface GeoResult { name: string; region: string | null; country: string | null; latitude: number; longitude: number }
export interface CalendarEvent { title: string; start: string; end: string; allDay: boolean; location: string | null; calendar: string; color: string }
export interface CalendarResult { events: CalendarEvent[]; errors: string[] }

export interface LayoutItem { id: number; x: number; y: number; w: number; h: number }
