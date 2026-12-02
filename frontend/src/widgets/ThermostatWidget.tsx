import { useEffect, useRef, useState } from 'react'
import { setCapability, useCapability, useDeviceInfo } from '../store/devices'
import { Tile, formatValue, useAction, type WidgetProps } from './common'

/** Uses target_temperature (setpoint) and measure_temperature (current) of one device. */
export function ThermostatWidget({ widget, editing }: WidgetProps) {
  const { deviceId, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const target = useCapability(deviceId, 'target_temperature')
  const measured = useCapability(deviceId, 'measure_temperature')
  const cap = device?.capabilities.find((c) => c.id === 'target_temperature')
  const step = cap?.step ?? 0.5
  const min = cap?.min ?? 5
  const max = cap?.max ?? 30
  const { status, error, run } = useAction()

  // Pending setpoint: tapping +/+/+ quickly sends one request after a short pause.
  const [pending, setPending] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const current = pending ?? (typeof target === 'number' ? target : null)

  const nudge = (delta: number) => {
    if (!deviceId || current === null) return
    const next = Math.min(max, Math.max(min, Math.round((current + delta) / step) * step))
    setPending(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      void run(() => setCapability(deviceId, 'target_temperature', next)).finally(() => setPending(null))
    }, 700)
  }

  return (
    <Tile
      icon={icon ?? '🌡️'}
      title={widget.title || device?.name || 'Thermostaat'}
      value={current === null ? '–' : `${current.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}°`}
      subtitle={error ?? `Nu ${formatValue(measured, device?.capabilities.find((c) => c.id === 'measure_temperature'), 'measure_temperature')}`}
      status={status}
      unavailable={device ? !device.available : false}
    >
      <div className="stepper">
        <button disabled={editing || current === null || current <= min} onClick={() => nudge(-step)} aria-label="Lager">−</button>
        <button disabled={editing || current === null || current >= max} onClick={() => nudge(step)} aria-label="Hoger">+</button>
      </div>
    </Tile>
  )
}
