import { setCapability, useCapability, useDeviceInfo } from '../store/devices'
import { Tile, useAction, type WidgetProps } from './common'
import { useLiveSlider } from './useLiveSlider'

export function DimmerWidget({ widget, editing }: WidgetProps) {
  const { deviceId, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const dim = useCapability(deviceId, 'dim')
  const onoff = useCapability(deviceId, 'onoff')
  const hasOnOff = device?.capabilities.some((c) => c.id === 'onoff') ?? true
  const { status, error, run } = useAction()

  // Sends while dragging; the dragged value is shown until the last request is done.
  const slider = useLiveSlider((v) => deviceId ? run(() => setCapability(deviceId, 'dim', v)) : Promise.resolve())
  const live = typeof dim === 'number' ? dim : 0
  const shown = slider.draft ?? live
  const on = hasOnOff ? onoff === true : live > 0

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
        {...slider.handlers}
      />
    </Tile>
  )
}
