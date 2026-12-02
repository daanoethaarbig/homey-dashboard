import { useState, type ReactNode } from 'react'
import type { CapabilityInfo, CapValue, Widget } from '../api/types'

export interface WidgetProps {
  widget: Widget
  /** In the editor widgets are shown but not clickable. */
  editing: boolean
}

export function Tile(props: {
  icon?: string
  title: string
  subtitle?: ReactNode
  value?: ReactNode
  active?: boolean
  status?: 'busy' | 'ok' | 'error' | null
  unavailable?: boolean
  onClick?: () => void
  children?: ReactNode
  className?: string
}) {
  const cls = ['tile', props.active && 'tile--active', props.unavailable && 'tile--unavailable',
    props.status && `tile--${props.status}`, props.onClick && 'tile--clickable', props.className].filter(Boolean).join(' ')
  return (
    <div className={cls} onClick={props.onClick} role={props.onClick ? 'button' : undefined}
      tabIndex={props.onClick ? 0 : undefined}
      onKeyDown={props.onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onClick!() } } : undefined}>
      <div className="tile__head">
        {props.icon && <span className="tile__icon">{props.icon}</span>}
        <span className="tile__title">{props.title}</span>
      </div>
      {props.value !== undefined && <div className="tile__value">{props.value}</div>}
      {props.children}
      {props.subtitle && <div className="tile__sub">{props.subtitle}</div>}
    </div>
  )
}

/** Wraps an async action with busy/ok/error feedback for the tile border. */
export function useAction() {
  const [status, setStatus] = useState<'busy' | 'ok' | 'error' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setStatus('busy'); setError(null)
    try {
      await fn()
      setStatus('ok')
      setTimeout(() => setStatus((s) => (s === 'ok' ? null : s)), 1200)
    } catch (e) {
      setStatus('error'); setError((e as Error).message)
      setTimeout(() => setStatus((s) => (s === 'error' ? null : s)), 4000)
    }
  }
  return { status, error, run }
}

const BOOLEAN_LABELS: Record<string, [string, string]> = {
  onoff: ['Aan', 'Uit'],
  alarm_contact: ['Open', 'Dicht'],
  alarm_motion: ['Beweging', 'Rust'],
  alarm_water: ['Lek!', 'Droog'],
  alarm_smoke: ['Rook!', 'OK'],
  alarm_battery: ['Batterij laag', 'OK'],
  locked: ['Op slot', 'Open'],
}

export function formatValue(value: CapValue | undefined, cap?: CapabilityInfo, capabilityId?: string): string {
  if (value === undefined || value === null) return '–'
  const id = cap?.id ?? capabilityId ?? ''
  if (typeof value === 'boolean') {
    const labels = BOOLEAN_LABELS[id] ?? (id.startsWith('alarm_') ? ['Alarm', 'OK'] : ['Ja', 'Nee'])
    return value ? labels[0] : labels[1]
  }
  if (typeof value === 'number') {
    if (id === 'dim' || id === 'windowcoverings_set' || id === 'volume_set') return `${Math.round(value * 100)}%`
    const decimals = cap?.decimals ?? (Math.abs(value) >= 100 ? 0 : 1)
    const n = value.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: decimals })
    return cap?.units ? `${n} ${cap.units}` : n
  }
  return String(value)
}

/** True for alarm_* capabilities that are currently "on", used to colour sensor tiles. */
export function isAlarm(capabilityId: string | undefined, value: CapValue | undefined) {
  return !!capabilityId && capabilityId.startsWith('alarm_') && value === true
}
