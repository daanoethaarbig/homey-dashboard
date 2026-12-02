import { useState } from 'react'
import { setCapability, useCapability, useDeviceInfo } from '../store/devices'
import { Tile, useAction, type WidgetProps } from './common'

export function DimmerWidget({ widget, editing }: WidgetProps) {
  const { deviceId, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const dim = useCapability(deviceId, 'dim')
  const onoff = useCapability(deviceId, 'onoff')
  const hasOnOff = device?.capabilities.some((c) => c.id === 'onoff') ?? true
  const { status, error, run } = useAction()

  // Local value while the slider is being dragged; the live value takes over again afterwards.
  const [dragging, setDragging] = useState<number | null>(null)
  const live = typeof dim === 'number' ? dim : 0
  const shown = dragging ?? live
  const on = hasOnOff ? onoff === true : live > 0

  const commit = (v: number) => {
    setDragging(null)
    if (deviceId) void run(() => setCapability(deviceId, 'dim', v))
  }

  return (
    <Tile
      icon={icon ?? '🔆'}
      title={widget.title || device?.name || 'Dimmer'}
      value={on ? `${Math.round(shown * 100)}%` : 'Uit'}
      subtitle={error ?? undefined}
      active={on}
      status={status}
      unavailable={device ? !device.available : false}
      onClick={editing || !deviceId || !hasOnOff ? undefined : () => run(() => setCapability(deviceId, 'onoff', !on))}
    >
      <input
        className="slider"
        type="range" min={0} max={1} step={0.01}
        value={shown}
        disabled={editing || !deviceId}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDragging(Number(e.target.value))}
        onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
      />
    </Tile>
  )
}
