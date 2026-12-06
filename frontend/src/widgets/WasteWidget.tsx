import { api } from '../api/rest'
import { useNow, usePolling } from '../lib/hooks'
import { wasteDayLabel, wasteStyle } from '../lib/waste'
import type { WidgetProps } from './common'

/** Afvalkalender pickups for the next 14 days. 204 (undefined) = no calendar set. Shared with the Home-balk. */
export const useWaste = () => usePolling(() => api.waste(14), 30 * 60_000)

export function WasteWidget({ widget }: WidgetProps) {
  const { data, error, loading } = useWaste()
  const now = useNow(60_000)
  const rows = Math.max(1, widget.h * 2 - 1)

  return (
    <div className="tile waste">
      <div className="tile__head">
        <span className="tile__icon">🗑</span>
        <span className="tile__title">{widget.title || 'Afval'}</span>
      </div>
      {loading && !data && <div className="tile__sub">Laden…</div>}
      {!loading && !data && <div className="tile__sub">{error ?? 'Stel een afvalkalender in bij Instellingen'}</div>}
      {data && !data.length && <div className="tile__sub">Geen ophaaldagen in de komende 2 weken</div>}
      {data && data.length > 0 && (
        <ul className="waste__list">
          {data.slice(0, rows).map((p) => {
            const st = wasteStyle(p.type)
            const label = wasteDayLabel(p.date, now)
            const soon = label === 'Vandaag' || label === 'Morgen'
            return (
              <li key={p.date + p.type} className={soon ? 'waste__row waste__row--soon' : 'waste__row'} style={{ borderColor: st.color }}>
                <span className="waste__icon">{st.icon}</span>
                <span className="waste__type">{st.label}</span>
                <span className="waste__day">{label}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
