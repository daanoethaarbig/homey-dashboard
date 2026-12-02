import { useCapability, useDeviceInfo } from '../store/devices'
import { Tile, formatValue, isAlarm, type WidgetProps } from './common'

const DEFAULT_ICONS: Record<string, string> = {
  measure_temperature: '🌡️', measure_humidity: '💧', measure_power: '⚡', meter_power: '🔌',
  alarm_contact: '🚪', alarm_motion: '🏃', measure_luminance: '☀️', measure_co2: '🫁', measure_battery: '🔋',
}

export function SensorWidget({ widget }: WidgetProps) {
  const { deviceId, capability, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const value = useCapability(deviceId, capability)
  const cap = device?.capabilities.find((c) => c.id === capability)

  return (
    <Tile
      icon={icon ?? DEFAULT_ICONS[capability ?? ''] ?? '📟'}
      title={widget.title || device?.name || 'Sensor'}
      value={formatValue(value, cap, capability)}
      subtitle={cap?.title}
      active={isAlarm(capability, value)}
      className={isAlarm(capability, value) ? 'tile--alarm' : undefined}
      unavailable={device ? !device.available : false}
    />
  )
}
