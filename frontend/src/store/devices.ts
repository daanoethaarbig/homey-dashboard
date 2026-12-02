import { create } from 'zustand'
import type { CapabilityChange, CapValue, DeviceInfo, FlowInfo, HomeyVariable, MoodInfo } from '../api/types'
import { api } from '../api/rest'

type Values = Record<string, Record<string, CapValue>>

interface DeviceState {
  /** Live values: values[deviceId][capability] */
  values: Values
  /** SignalR connected */
  live: boolean
  /** Backend can reach Homey */
  homeyOnline: boolean
  /** Device metadata (names, units, min/max) loaded once from /api/homey/devices */
  devices: Record<string, DeviceInfo>
  devicesLoaded: boolean
  flows: FlowInfo[] | null
  moods: MoodInfo[] | null
  variables: HomeyVariable[] | null

  applyChanges: (changes: CapabilityChange[]) => void
  replaceAll: (values: Values, online: boolean) => void
  setLive: (live: boolean) => void
  setHomeyOnline: (online: boolean) => void
  setLocal: (deviceId: string, capability: string, value: CapValue) => void
  loadDevices: (force?: boolean) => Promise<void>
  loadFlows: () => Promise<void>
  loadMoods: () => Promise<void>
  loadVariables: () => Promise<void>
}

export const useDevices = create<DeviceState>((set, get) => ({
  values: {},
  live: false,
  homeyOnline: true,
  devices: {},
  devicesLoaded: false,
  flows: null,
  moods: null,
  variables: null,

  applyChanges: (changes) => set((s) => {
    const values = { ...s.values }
    for (const c of changes) values[c.deviceId] = { ...values[c.deviceId], [c.capability]: c.value }
    return { values }
  }),
  replaceAll: (values, online) => set({ values, homeyOnline: online }),
  setLive: (live) => set({ live }),
  setHomeyOnline: (homeyOnline) => set({ homeyOnline }),
  setLocal: (deviceId, capability, value) => get().applyChanges([{ deviceId, capability, value }]),

  loadDevices: async (force) => {
    if (get().devicesLoaded && !force) return
    const list = await api.devices()
    set({ devices: Object.fromEntries(list.map((d) => [d.id, d])), devicesLoaded: true })
  },
  loadFlows: async () => set({ flows: await api.flows() }),
  loadMoods: async () => set({ moods: await api.moods() }),
  loadVariables: async () => set({ variables: await api.variables() }),
}))

/** Subscribe to exactly one capability value; only re-renders when that value changes. */
export function useCapability(deviceId: string | undefined, capability: string | undefined): CapValue | undefined {
  return useDevices((s) => (deviceId && capability ? s.values[deviceId]?.[capability] : undefined))
}

export function useDeviceInfo(deviceId: string | undefined): DeviceInfo | undefined {
  return useDevices((s) => (deviceId ? s.devices[deviceId] : undefined))
}

/**
 * Sets a capability with an optimistic update. On failure the old value is restored and the error rethrown.
 */
export async function setCapability(deviceId: string, capability: string, value: CapValue) {
  const { values, setLocal } = useDevices.getState()
  const previous = values[deviceId]?.[capability] ?? null
  setLocal(deviceId, capability, value)
  try {
    await api.setCapability(deviceId, capability, value)
  } catch (e) {
    setLocal(deviceId, capability, previous)
    throw e
  }
}
