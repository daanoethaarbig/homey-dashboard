import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { setCapability, useDevices } from '../store/devices'
import { Tile, useAction, type WidgetProps } from './common'
import { groupLevel, planDim, planToggle, type CapabilityCommand, type GroupMember } from './lightGroup'

/** Sends all commands in parallel; reports how many lamps did not respond. */
async function execute(commands: CapabilityCommand[]) {
  const results = await Promise.allSettled(commands.map((c) => setCapability(c.deviceId, c.capability, c.value)))
  const failedDevices = new Set(commands.filter((_, i) => results[i].status === 'rejected').map((c) => c.deviceId))
  if (failedDevices.size) {
    const total = new Set(commands.map((c) => c.deviceId)).size
    throw new Error(`${failedDevices.size} van ${total} lampen reageerden niet`)
  }
}

export function LightGroupWidget({ widget, editing }: WidgetProps) {
  const { deviceIds = [], icon } = widget.config
  const devices = useDevices((s) => s.devices)
  // Flat list [onoff, dim, onoff, dim, …] so useShallow only re-renders when one of these values changes.
  const raw = useDevices(useShallow((s) => deviceIds.flatMap((id) => [s.values[id]?.onoff ?? null, s.values[id]?.dim ?? null])))
  const { status, error, run } = useAction()
  const [dragging, setDragging] = useState<number | null>(null)

  const members = useMemo<GroupMember[]>(() => deviceIds.map((id, i) => {
    const dim = raw[i * 2 + 1]
    return {
      id,
      on: raw[i * 2] === true,
      dim: typeof dim === 'number' ? dim : null,
      dimmable: devices[id]?.capabilities.some((c) => c.id === 'dim') ?? typeof dim === 'number',
    }
  }), [deviceIds, raw, devices])

  const onCount = members.filter((m) => m.on).length
  const anyOn = onCount > 0
  const hasDimmable = members.some((m) => m.dimmable)
  const level = groupLevel(members)
  const shown = dragging ?? level ?? 0

  const commit = (v: number) => {
    setDragging(null)
    void run(() => execute(planDim(members, v)))
  }

  return (
    <Tile
      icon={icon ?? '💡'}
      title={widget.title || 'Lampengroep'}
      value={!anyOn ? 'Uit' : hasDimmable ? `${Math.round(shown * 100)}%` : 'Aan'}
      subtitle={error ?? (deviceIds.length ? `${onCount} van ${deviceIds.length} aan` : 'Kies lampen')}
      active={anyOn}
      status={status}
      onClick={editing || !deviceIds.length ? undefined : () => run(() => execute(planToggle(members)))}
    >
      {hasDimmable && (
        <input
          className="slider"
          type="range" min={0} max={1} step={0.01}
          value={anyOn || dragging !== null ? shown : 0}
          disabled={editing}
          aria-label="Helderheid groep"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDragging(Number(e.target.value))}
          onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
        />
      )}
    </Tile>
  )
}
