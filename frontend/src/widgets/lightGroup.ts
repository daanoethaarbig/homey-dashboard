/** Pure logic for the LightGroup widget: what to send to which lamp. No React, easy to test. */

export interface GroupMember {
  id: string
  on: boolean
  /** Current dim level 0–1, null when unknown or not dimmable. */
  dim: number | null
  dimmable: boolean
}

export interface CapabilityCommand { deviceId: string; capability: 'onoff' | 'dim'; value: boolean | number }

/** Tap on the tile: if any lamp is on everything goes off, otherwise everything goes on. */
export function planToggle(members: GroupMember[]): CapabilityCommand[] {
  const target = !members.some((m) => m.on)
  return members.filter((m) => m.on !== target).map((m) => ({ deviceId: m.id, capability: 'onoff', value: target }))
}

/**
 * Slider released at level `level` (0–1).
 * - 0: the whole group goes off (dimmable lamps keep their dim level for next time).
 * - > 0: dimmable lamps get that level and are switched on.
 *   Non-dimmable lamps keep their state; only when the whole group was off are they switched on too.
 */
export function planDim(members: GroupMember[], level: number): CapabilityCommand[] {
  if (level <= 0) {
    return members.filter((m) => m.on).map((m) => ({ deviceId: m.id, capability: 'onoff', value: false }))
  }
  const groupWasOff = !members.some((m) => m.on)
  const commands: CapabilityCommand[] = []
  for (const m of members) {
    if (m.dimmable) {
      commands.push({ deviceId: m.id, capability: 'dim', value: level })
      if (!m.on) commands.push({ deviceId: m.id, capability: 'onoff', value: true })
    } else if (groupWasOff && !m.on) {
      commands.push({ deviceId: m.id, capability: 'onoff', value: true })
    }
  }
  return commands
}

/** Level shown on the slider: average of the dimmable lamps that are on (or of all dimmable lamps when none are on). */
export function groupLevel(members: GroupMember[]): number | null {
  const dimmable = members.filter((m) => m.dimmable && m.dim !== null)
  const lit = dimmable.filter((m) => m.on)
  const source = lit.length ? lit : dimmable
  if (!source.length) return null
  return source.reduce((sum, m) => sum + (m.dim ?? 0), 0) / source.length
}
