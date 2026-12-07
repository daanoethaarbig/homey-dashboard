import { api } from '../api/rest'
import { useNow, usePolling } from '../lib/hooks'
import { rainSummary } from '../lib/rain'
import { useSettings } from '../store/settings'
import type { WidgetProps } from './common'

/** Rain in the next 2 hours (Buienradar). Shared with the Home-balk so both poll the same way. */
export const useRain = () => {
  const configured = useSettings((s) => s.settings?.weather.latitude != null)
  const result = usePolling(configured ? api.rain : null, 5 * 60_000, [configured])
  return { ...result, configured }
}

export function RainWidget({ widget }: WidgetProps) {
  const { data, error, configured } = useRain()
  const now = useNow(60_000)
  const points = data?.points ?? []
  const summary = rainSummary(points, now)
  const max = Math.max(2, ...points.map((p) => p.mmPerHour))

  return (
    <div className="tile rain">
      <div className="tile__head">
        <span className="tile__icon">🌧</span>
        <span className="tile__title">{widget.title || 'Buienradar'}</span>
      </div>
      {!configured && <div className="tile__sub">Stel een weerlocatie in bij Instellingen</div>}
      {configured && !summary && <div className="tile__sub">{error ?? (data === undefined ? 'Laden…' : 'Geen regenradar beschikbaar')}</div>}
      {summary && <>
        <div className="rain__summary">{summary}</div>
        <div className="rain__bars" role="img" aria-label={summary}>
          {points.map((p) => (
            <span key={p.time} className="rain__bar" title={`${p.time} · ${p.mmPerHour.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mm/u`}
              style={{ height: `${Math.max(p.mmPerHour > 0 ? 6 : 2, (p.mmPerHour / max) * 100)}%` }} />
          ))}
        </div>
        <div className="rain__axis muted"><span>{points[0]?.time}</span><span>{points.at(-1)?.time}</span></div>
      </>}
    </div>
  )
}
