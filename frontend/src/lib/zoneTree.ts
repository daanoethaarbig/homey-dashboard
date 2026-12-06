import type { CapValue, DeviceInfo, MoodInfo, WidgetConfig, WidgetType, ZoneInfo } from '../api/types'

/**
 * The Home and its Zoneschermen, built live from Homey's zones (see CONTEXT.md and docs/adr/0001).
 * Pure functions: no React, no stores, so the rules stay in one place.
 */

/** Per-tablet tuning: hidden zones/devices/moods and a custom order per parent zone. */
export interface HomePrefs {
  hidden: string[]
  /** order[zoneId] = ids (child zones, devices, moods) in the order the user chose */
  order: Record<string, string[]>
}

export const emptyPrefs: HomePrefs = { hidden: [], order: {} }

export interface ZoneTree {
  root: ZoneInfo | null
  byId: Map<string, ZoneInfo>
  children: Map<string, ZoneInfo[]>
}

export function buildTree(zones: ZoneInfo[]): ZoneTree {
  const byId = new Map(zones.map((z) => [z.id, z]))
  const children = new Map<string, ZoneInfo[]>()
  for (const z of zones) {
    // A parent that does not exist (anymore) makes the zone a root.
    const parent = z.parentId && byId.has(z.parentId) ? z.parentId : ''
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(z)
  }
  for (const list of children.values()) list.sort((a, b) => a.index - b.index)
  const roots = children.get('') ?? []
  return { root: roots[0] ?? null, byId, children }
}

/** Home › Eerste verdieping › Badkamer: the root first, `zoneId` last. */
export function pathTo(tree: ZoneTree, zoneId: string): ZoneInfo[] {
  const path: ZoneInfo[] = []
  for (let z = tree.byId.get(zoneId); z; z = z.parentId ? tree.byId.get(z.parentId) : undefined) {
    path.unshift(z)
    if (path.length > 50) break // guard against a cycle
  }
  return path
}

/** Applies the user's order for one parent; items not in it keep their default order, after the ordered ones. */
export function applyOrder<T>(items: T[], idOf: (t: T) => string, order: string[] | undefined): T[] {
  if (!order?.length) return items
  const pos = new Map(order.map((id, i) => [id, i]))
  return items
    .map((item, i) => ({ item, i, p: pos.get(idOf(item)) }))
    .sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity) || a.i - b.i)
    .map((x) => x.item)
}

// ---------------------------------------------------------------- Hoofdfunctie

export type DeviceGroup = 'light' | 'climate' | 'other'

export interface DeviceWidget {
  type: WidgetType
  config: WidgetConfig
  group: DeviceGroup
}

const SENSOR_PRIORITY = [
  'alarm_smoke', 'alarm_water', 'alarm_co', 'alarm_fire', 'alarm_heat', 'alarm_contact', 'alarm_motion',
  'measure_temperature', 'measure_power', 'meter_power', 'measure_humidity', 'measure_co2', 'measure_luminance',
]
const CLASS_ICONS: Record<string, string> = {
  light: '💡', socket: '🔌', fan: '🌀', heater: '🔥', kettle: '🫖', coffeemachine: '☕', tv: '📺',
  vacuumcleaner: '🧹', lock: '🔒', doorbell: '🔔', camera: '📷', button: '🔘', curtain: '🪟', blinds: '🪟',
}

/** The one widget a device gets on its Zonescherm, chosen by its main capability. Null: nothing useful to show. */
export function deviceWidget(d: DeviceInfo): DeviceWidget | null {
  const has = (id: string) => d.capabilities.some((c) => c.id === id)
  const icon = d.class ? CLASS_ICONS[d.class] : undefined
  const isLight = d.class === 'light'
  const base: WidgetConfig = { deviceId: d.id, ...(icon ? { icon } : {}) }

  if (has('dim') && (isLight || has('onoff'))) return { type: 'Dimmer', config: base, group: isLight ? 'light' : 'other' }
  if (has('target_temperature')) return { type: 'Thermostat', config: base, group: 'climate' }
  if (has('windowcoverings_set') || has('windowcoverings_state')) return { type: 'Cover', config: base, group: 'other' }
  if (has('speaker_playing')) return { type: 'Media', config: { ...base, source: 'homey' }, group: 'other' }
  if (has('onoff')) return { type: 'Toggle', config: { ...base, capability: 'onoff' }, group: isLight ? 'light' : 'other' }

  const sensor = SENSOR_PRIORITY.find(has)
    ?? d.capabilities.find((c) => (c.id.startsWith('measure_') || c.id.startsWith('alarm_')) && !c.id.includes('battery'))?.id
  if (sensor) {
    const climate = sensor === 'measure_temperature' || sensor === 'measure_humidity' || sensor === 'measure_co2'
    return { type: 'Sensor', config: { deviceId: d.id, capability: sensor }, group: climate ? 'climate' : 'other' }
  }
  return null
}

export const GROUP_LABELS: Record<DeviceGroup, string> = { light: 'Verlichting', climate: 'Klimaat', other: 'Overig' }
const GROUP_ORDER: DeviceGroup[] = ['light', 'climate', 'other']

// ---------------------------------------------------------------- what is on a Zonescherm

export interface ZoneContent {
  zones: ZoneInfo[]
  devices: { device: DeviceInfo; widget: DeviceWidget; hidden: boolean }[]
  moods: { mood: MoodInfo; hidden: boolean }[]
}

/** Devices per zone id. */
export function devicesByZone(devices: DeviceInfo[]): Map<string, DeviceInfo[]> {
  const m = new Map<string, DeviceInfo[]>()
  for (const d of devices) {
    if (!d.zoneId) continue
    if (!m.has(d.zoneId)) m.set(d.zoneId, [])
    m.get(d.zoneId)!.push(d)
  }
  return m
}

/** True when the zone or anything below it has a device (with a widget) or a mood that is not hidden. */
export function hasContent(tree: ZoneTree, zoneId: string, byZone: Map<string, DeviceInfo[]>, moods: MoodInfo[], hidden: Set<string>): boolean {
  if (hidden.has(zoneId)) return false
  if ((byZone.get(zoneId) ?? []).some((d) => !hidden.has(d.id) && deviceWidget(d))) return true
  if (moods.some((m) => m.zoneId === zoneId && !hidden.has(m.id))) return true
  return (tree.children.get(zoneId) ?? []).some((c) => hasContent(tree, c.id, byZone, moods, hidden))
}

/**
 * Everything on one Zonescherm, in display order. With `includeHidden` (edit mode) hidden items stay in,
 * marked hidden, so they can be shown again; empty child zones are always left out.
 */
export function zoneContent(tree: ZoneTree, zoneId: string, devices: DeviceInfo[], moods: MoodInfo[], prefs: HomePrefs, includeHidden: boolean): ZoneContent {
  const hidden = new Set(prefs.hidden)
  const order = prefs.order[zoneId]
  const byZone = devicesByZone(devices)
  const noneHidden = new Set<string>()

  const zones = applyOrder(
    (tree.children.get(zoneId) ?? []).filter((z) =>
      includeHidden ? hasContent(tree, z.id, byZone, moods, noneHidden) : hasContent(tree, z.id, byZone, moods, hidden)),
    (z) => z.id, order)

  const own = (byZone.get(zoneId) ?? [])
    .map((device) => ({ device, widget: deviceWidget(device)!, hidden: hidden.has(device.id) }))
    .filter((x) => x.widget && (includeHidden || !x.hidden))
    .sort((a, b) => GROUP_ORDER.indexOf(a.widget.group) - GROUP_ORDER.indexOf(b.widget.group) || a.device.name.localeCompare(b.device.name, 'nl'))

  const zoneMoods = moods.filter((m) => m.zoneId === zoneId)
    .map((mood) => ({ mood, hidden: hidden.has(mood.id) }))
    .filter((x) => includeHidden || !x.hidden)

  return { zones, devices: applyOrder(own, (x) => x.device.id, order), moods: applyOrder(zoneMoods, (x) => x.mood.id, order) }
}

/**
 * Where tapping a zone tile goes: a zone with no devices or moods of its own and exactly one child zone
 * is skipped (e.g. "Kelder" that only contains another "Kelder").
 */
export function tapTarget(tree: ZoneTree, zoneId: string, devices: DeviceInfo[], moods: MoodInfo[], prefs: HomePrefs): string {
  let id = zoneId
  for (let i = 0; i < 20; i++) {
    const c = zoneContent(tree, id, devices, moods, prefs, false)
    if (c.devices.length || c.moods.length || c.zones.length !== 1) return id
    id = c.zones[0].id
  }
  return id
}

// ---------------------------------------------------------------- Zonestatus

export interface ZoneStatus {
  lightsOn: number
  temperature: number | null
  open: number
  motion: boolean
  alarm: boolean
}

const ALARMS = ['alarm_smoke', 'alarm_water', 'alarm_co', 'alarm_fire', 'alarm_heat', 'alarm_gas']

/** Summary of the zone and everything below it. Hidden zones and devices do not count. */
export function zoneStatus(tree: ZoneTree, zoneId: string, byZone: Map<string, DeviceInfo[]>,
  values: Record<string, Record<string, CapValue>>, hidden: Set<string>): ZoneStatus {
  const s: ZoneStatus = { lightsOn: 0, temperature: null, open: 0, motion: false, alarm: false }
  const temps: number[] = []
  const visit = (id: string) => {
    if (hidden.has(id)) return
    for (const d of byZone.get(id) ?? []) {
      if (hidden.has(d.id)) continue
      const v = values[d.id] ?? {}
      if (d.class === 'light' && v.onoff === true) s.lightsOn++
      if (typeof v.measure_temperature === 'number') temps.push(v.measure_temperature)
      if (v.alarm_contact === true) s.open++
      if (v.alarm_motion === true) s.motion = true
      if (ALARMS.some((a) => v[a] === true)) s.alarm = true
    }
    for (const c of tree.children.get(id) ?? []) visit(c.id)
  }
  visit(zoneId)
  if (temps.length) s.temperature = Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
  return s
}

/** Ids of the lights that are on (and reachable) in the zone and everything below it. Hidden ones do not count. */
export function lightsOnIn(tree: ZoneTree, zoneId: string, byZone: Map<string, DeviceInfo[]>,
  values: Record<string, Record<string, CapValue>>, hidden: Set<string>): string[] {
  const ids: string[] = []
  const visit = (id: string) => {
    if (hidden.has(id)) return
    for (const d of byZone.get(id) ?? []) {
      if (!hidden.has(d.id) && d.available && d.class === 'light' && values[d.id]?.onoff === true) ids.push(d.id)
    }
    for (const c of tree.children.get(id) ?? []) visit(c.id)
  }
  visit(zoneId)
  return ids
}

// ---------------------------------------------------------------- editing helpers

export function toggleHidden(prefs: HomePrefs, id: string): HomePrefs {
  const hidden = prefs.hidden.includes(id) ? prefs.hidden.filter((x) => x !== id) : [...prefs.hidden, id]
  return { ...prefs, hidden }
}

/** Moves `id` one place up or down within `ids` (the current display order of one section) and stores it. */
export function move(prefs: HomePrefs, zoneId: string, ids: string[], id: string, dir: -1 | 1): HomePrefs {
  const i = ids.indexOf(id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= ids.length) return prefs
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  // Keep the order of the other sections of this zone (zones/devices/moods share one list).
  const rest = (prefs.order[zoneId] ?? []).filter((x) => !ids.includes(x))
  return { ...prefs, order: { ...prefs.order, [zoneId]: [...next, ...rest] } }
}
