import type { CapValue, DeviceInfo } from '../api/types'
import { pathTo, type ZoneTree } from './zoneTree'

/**
 * The Huisstatus: what is on, what is unreachable and which batteries run low, for the whole house.
 * Hidden devices (and everything below a hidden zone) do not count, as on the Zonestatus.
 */
export interface StatusItem { deviceId: string; name: string; zoneName: string | null }
export interface HouseStatus {
  lightsOn: StatusItem[]
  unavailable: StatusItem[]
  lowBattery: (StatusItem & { battery: number | null })[]
}

export function houseStatus(tree: ZoneTree, devices: DeviceInfo[], values: Record<string, Record<string, CapValue>>,
  hidden: Set<string>, batteryThreshold = 20): HouseStatus {
  const s: HouseStatus = { lightsOn: [], unavailable: [], lowBattery: [] }
  for (const d of devices) {
    if (isHidden(tree, d, hidden)) continue
    const item: StatusItem = { deviceId: d.id, name: d.name, zoneName: d.zoneName }
    const v = values[d.id] ?? {}
    if (!d.available) s.unavailable.push(item)
    else if (d.class === 'light' && v.onoff === true) s.lightsOn.push(item)
    const battery = typeof v.measure_battery === 'number' ? v.measure_battery : null
    if ((battery !== null && battery < batteryThreshold) || v.alarm_battery === true) s.lowBattery.push({ ...item, battery })
  }
  const byName = (a: StatusItem, b: StatusItem) => a.name.localeCompare(b.name, 'nl')
  s.lightsOn.sort(byName)
  s.unavailable.sort(byName)
  s.lowBattery.sort((a, b) => (a.battery ?? -1) - (b.battery ?? -1) || byName(a, b))
  return s
}

function isHidden(tree: ZoneTree, d: DeviceInfo, hidden: Set<string>) {
  if (hidden.has(d.id)) return true
  return !!d.zoneId && pathTo(tree, d.zoneId).some((z) => hidden.has(z.id))
}
