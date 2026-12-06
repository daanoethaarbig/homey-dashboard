import { describe, expect, it } from 'vitest'
import type { CapValue, DeviceInfo, ZoneInfo } from '../api/types'
import { buildTree, devicesByZone, lightsOnIn } from './zoneTree'
import { houseStatus } from './houseStatus'

const zone = (id: string, parentId: string | null, index = 0): ZoneInfo => ({ id, name: id, parentId, index, icon: null })
const zones = [zone('home', null), zone('floor1', 'home', 0), zone('room1', 'floor1'), zone('floor2', 'home', 1)]
const tree = buildTree(zones)

const dev = (id: string, zoneId: string, cls: string, available = true): DeviceInfo =>
  ({ id, name: id, class: cls, zoneId, zoneName: zoneId, available, capabilities: [] })

describe('houseStatus', () => {
  it('lists lights that are on, not lights that are off or sockets', () => {
    const devices = [dev('a', 'room1', 'light'), dev('b', 'room1', 'light'), dev('s', 'room1', 'socket')]
    const values = { a: { onoff: true }, b: { onoff: false }, s: { onoff: true } }
    const s = houseStatus(tree, devices, values, new Set())
    expect(s.lightsOn.map((x) => x.deviceId)).toEqual(['a'])
    expect(s.lightsOn[0]).toEqual({ deviceId: 'a', name: 'a', zoneName: 'room1' })
  })

  it('counts an unavailable light as unavailable, not as on', () => {
    const s = houseStatus(tree, [dev('a', 'room1', 'light', false)], { a: { onoff: true } }, new Set())
    expect(s.unavailable.map((x) => x.deviceId)).toEqual(['a'])
    expect(s.lightsOn).toEqual([])
  })

  it('lists low batteries below the threshold, lowest first, alarm-only first', () => {
    const devices = [dev('x', 'room1', 'sensor'), dev('y', 'room1', 'sensor'), dev('z', 'room1', 'sensor'), dev('w', 'room1', 'sensor')]
    const values: Record<string, Record<string, CapValue>> = {
      x: { measure_battery: 15 }, y: { measure_battery: 20 }, z: { alarm_battery: true }, w: { measure_battery: 5 },
    }
    const s = houseStatus(tree, devices, values, new Set())
    expect(s.lowBattery.map((b) => [b.deviceId, b.battery])).toEqual([['z', null], ['w', 5], ['x', 15]])
  })

  it('ignores hidden devices and devices below a hidden zone', () => {
    const devices = [dev('a', 'room1', 'light'), dev('b', 'floor2', 'light', false)]
    const values = { a: { onoff: true }, b: {} }
    expect(houseStatus(tree, devices, values, new Set(['floor1', 'b']))).toEqual({ lightsOn: [], unavailable: [], lowBattery: [] })
  })
})

describe('lightsOnIn', () => {
  const devices = [dev('a', 'floor1', 'light'), dev('b', 'room1', 'light'), dev('c', 'floor2', 'light'), dev('d', 'room1', 'light', false), dev('e', 'room1', 'socket')]
  const values = { a: { onoff: true }, b: { onoff: true }, c: { onoff: true }, d: { onoff: true }, e: { onoff: true } }

  it('returns the lit lights of the zone and the zones below it', () => {
    expect(lightsOnIn(tree, 'floor1', devicesByZone(devices), values, new Set()).sort()).toEqual(['a', 'b'])
  })

  it('skips hidden devices', () => {
    expect(lightsOnIn(tree, 'home', devicesByZone(devices), values, new Set(['b', 'floor2']))).toEqual(['a'])
  })
})
