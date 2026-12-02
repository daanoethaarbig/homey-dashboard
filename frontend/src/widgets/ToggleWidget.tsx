import { setCapability, useCapability, useDeviceInfo } from '../store/devices'
import { Tile, useAction, type WidgetProps } from './common'

export function ToggleWidget({ widget, editing }: WidgetProps) {
  const { deviceId, capability = 'onoff', icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const value = useCapability(deviceId, capability)
  const { status, error, run } = useAction()
  const on = value === true

  return (
    <Tile
      icon={icon ?? '💡'}
      title={widget.title || device?.name || 'Schakelaar'}
      value={<span className={`switch ${on ? 'switch--on' : ''}`}><span /></span>}
      subtitle={error ?? (device ? (on ? 'Aan' : 'Uit') : 'Kies een apparaat')}
      active={on}
      status={status}
      unavailable={device ? !device.available : false}
      onClick={editing || !deviceId ? undefined : () => run(() => setCapability(deviceId, capability, !on))}
    />
  )
}
