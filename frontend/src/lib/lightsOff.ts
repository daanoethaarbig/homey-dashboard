import { api } from '../api/rest'
import { useDevices } from '../store/devices'

/** Turns lights off: optimistic in the UI, all at once; each light that fails is set back to "on". */
export async function turnOffLights(ids: string[]): Promise<{ failed: string[] }> {
  const { setLocal } = useDevices.getState()
  for (const id of ids) setLocal(id, 'onoff', false)
  const results = await Promise.allSettled(ids.map((id) => api.setCapability(id, 'onoff', false)))
  const failed = ids.filter((_, i) => results[i].status === 'rejected')
  for (const id of failed) setLocal(id, 'onoff', true)
  return { failed }
}

export const lampenText = (n: number) => (n === 1 ? '1 lamp' : `${n} lampen`)
