import { useEffect, useMemo, useState } from 'react'
import { useDevices } from '../store/devices'
import { useHome } from '../store/home'
import { houseStatus, type HouseStatus, type StatusItem } from '../lib/houseStatus'
import { lampenText, turnOffLights } from '../lib/lightsOff'
import type { WidgetProps } from './common'

const EMPTY: HouseStatus = { lightsOn: [], unavailable: [], lowBattery: [] }

/** Huisstatus: what is on, what is unreachable and which batteries run low, with "Alle lampen uit". */
export function HouseStatusWidget({ widget, editing }: WidgetProps) {
  const status = useHouseStatus(widget.config.batteryThreshold ?? 20)
  const [message, setMessage] = useState<string | null>(null)
  const { lightsOn, unavailable, lowBattery } = status ?? EMPTY

  const off = async (ids: string[]) => {
    setMessage(null)
    const { failed } = await turnOffLights(ids)
    if (failed.length) setMessage(`${lampenText(failed.length)} reageerde${failed.length === 1 ? '' : 'n'} niet`)
  }
  const allOff = () => {
    if (confirm(`${lampenText(lightsOn.length)} uitzetten?`)) void off(lightsOn.map((l) => l.deviceId))
  }
  const empty = !lightsOn.length && !unavailable.length && !lowBattery.length

  return (
    <div className="tile house">
      <div className="tile__head">
        <span className="tile__icon">🏠</span>
        <span className="tile__title">{widget.title || 'Huisstatus'}</span>
        {lightsOn.length > 0 && !editing && <button className="btn house__off" onClick={allOff}>Alle lampen uit</button>}
      </div>
      {!status && <div className="tile__sub">Laden…</div>}
      {status && empty && <div className="house__ok">Alles in orde ✓</div>}
      <div className="house__lists">
        <Group icon="💡" title="Aan" items={lightsOn} onTap={editing ? undefined : (i) => void off([i.deviceId])} />
        <Group icon="⚠" title="Onbereikbaar" items={unavailable} />
        <Group icon="🔋" title="Batterij bijna leeg" items={lowBattery}
          extra={(i) => { const b = lowBattery.find((x) => x.deviceId === i.deviceId)?.battery; return b === null || b === undefined ? 'laag' : `${b}%` }} />
      </div>
      {message && <div className="tile__sub error">{message}</div>}
    </div>
  )
}

function Group({ icon, title, items, onTap, extra }: {
  icon: string; title: string; items: StatusItem[]; onTap?: (i: StatusItem) => void; extra?: (i: StatusItem) => string
}) {
  if (!items.length) return null
  return (
    <section className="house__group">
      <h3 className="house__title">{icon} {title} <span className="muted">{items.length}</span></h3>
      <ul className="house__list">
        {items.map((i) => (
          <li key={i.deviceId}>
            {onTap
              ? <button className="house__item house__item--tap" onClick={() => onTap(i)} title="Tik om uit te zetten">{i.name}</button>
              : <span className="house__item">{i.name}</span>}
            <span className="muted"> {extra ? extra(i) : i.zoneName ?? ''}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The Huisstatus from the live stores; also used by the Home-balk. */
export function useHouseStatus(batteryThreshold = 20) {
  const devicesMap = useDevices((s) => s.devices)
  const values = useDevices((s) => s.values)
  const tree = useHome((s) => s.tree)
  const hiddenList = useHome((s) => s.prefs.hidden)
  const devicesLoaded = useDevices((s) => s.devicesLoaded)
  // On a Dashboard page the zones may not be loaded yet (the Home loads them).
  useEffect(() => {
    void useHome.getState().loadZones()
    useDevices.getState().loadDevices().catch(() => { /* status bar shows Homey offline */ })
  }, [])
  return useMemo<HouseStatus | null>(() => {
    if (!tree || !devicesLoaded) return null
    return houseStatus(tree, Object.values(devicesMap), values, new Set(hiddenList), batteryThreshold)
  }, [tree, devicesLoaded, devicesMap, values, hiddenList, batteryThreshold])
}
