import { api } from '../api/rest'
import type { CalendarEvent } from '../api/types'
import { useNow, usePolling } from '../lib/hooks'
import { dayName, weatherIcon, weatherLabel } from '../lib/weather'
import { useHasCalendars, useSettings } from '../store/settings'
import type { WidgetProps } from './common'

// ---------------------------------------------------------------- clock

export function ClockWidget({ widget }: WidgetProps) {
  const now = useNow(1000)
  const big = widget.h >= 2
  return (
    <div className={`tile clock ${big ? 'clock--big' : ''}`}>
      <div className="clock__time">
        {now.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: widget.config.showSeconds ? '2-digit' : undefined })}
      </div>
      <div className="clock__date">{now.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    </div>
  )
}

// ---------------------------------------------------------------- weather

export function useWeather() {
  const lat = useSettings((s) => s.settings?.weather.latitude)
  const lon = useSettings((s) => s.settings?.weather.longitude)
  // The backend caches 10 minutes; polling every 5 keeps screens fresh without extra Open-Meteo calls.
  return usePolling(lat != null && lon != null ? api.weather : null, 5 * 60_000, [lat, lon])
}

export function WeatherWidget({ widget }: WidgetProps) {
  const { data: w, error } = useWeather()
  const configured = useSettings((s) => s.settings?.weather.latitude != null)

  if (!configured) return <div className="tile"><div className="tile__head"><span className="tile__icon">🌤️</span><span className="tile__title">Weer</span></div><div className="tile__sub">Kies je locatie bij Instellingen</div></div>
  if (!w) return <div className="tile"><div className="tile__sub">{error ?? 'Laden…'}</div></div>

  const showDays = widget.h >= 3 || widget.w >= 5
  const showHours = widget.h >= 4 && widget.w >= 4
  const today = w.daily[0]
  return (
    <div className="tile weather">
      <div className="weather__now">
        <span className="weather__icon">{weatherIcon(w.current.code, w.current.isDay)}</span>
        <div>
          <div className="weather__temp">{Math.round(w.current.temperature)}°</div>
          <div className="tile__sub">{weatherLabel(w.current.code)}{w.location ? ` · ${w.location}` : ''}</div>
        </div>
      </div>
      {today && <div className="tile__sub">↑ {Math.round(today.max)}° ↓ {Math.round(today.min)}° · voelt als {Math.round(w.current.apparentTemperature)}° · 💧 {today.precipitationProbability}%</div>}
      {showHours && (
        <div className="weather__hours">
          {w.hourly.slice(0, 8).map((h) => (
            <div key={h.time}><small>{h.time.slice(11, 13)}u</small><span>{weatherIcon(h.code)}</span><b>{Math.round(h.temperature)}°</b></div>
          ))}
        </div>
      )}
      {showDays && (
        <div className="weather__days">
          {w.daily.slice(0, widget.w >= 4 ? 6 : 4).map((d, i) => (
            <div key={d.date}>
              <small>{dayName(d.date, i)}</small>
              <span>{weatherIcon(d.code)}</span>
              <b>{Math.round(d.max)}°</b><small>{Math.round(d.min)}°</small>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- calendar

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Local day ("yyyy-mm-dd") an event starts on; all-day events carry the date already. */
function eventDay(e: CalendarEvent) { return e.allDay ? e.start : isoDay(new Date(e.start)) }

function dayLabel(day: string, today: Date) {
  const t = isoDay(today)
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1)
  if (day === t) return 'Vandaag'
  if (day === isoDay(tomorrow)) return 'Morgen'
  return new Date(day + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'short' })
}

export function upcomingEvents(events: CalendarEvent[], now: Date) {
  return events.filter((e) => (e.allDay ? e.end > isoDay(now) : new Date(e.end) > now))
}

export function CalendarWidget({ widget }: WidgetProps) {
  const days = widget.config.days ?? 7
  const hasCalendars = useHasCalendars()
  const { data, error } = usePolling(hasCalendars ? () => api.calendar(days) : null, 5 * 60_000, [days, hasCalendars])
  const now = useNow(60_000)

  if (!hasCalendars) return <div className="tile"><div className="tile__head"><span className="tile__icon">📅</span><span className="tile__title">Agenda</span></div><div className="tile__sub">Voeg een agenda toe bij Instellingen</div></div>

  const events = upcomingEvents(data?.events ?? [], now)
  const groups = new Map<string, CalendarEvent[]>()
  for (const e of events) {
    const day = e.allDay && e.start < isoDay(now) ? isoDay(now) : eventDay(e) // multi-day event that started earlier
    groups.set(day, [...(groups.get(day) ?? []), e])
  }

  return (
    <div className="tile agenda">
      <div className="tile__head"><span className="tile__icon">{widget.config.icon ?? '📅'}</span><span className="tile__title">{widget.title || 'Agenda'}</span></div>
      <div className="agenda__list">
        {!data && <div className="tile__sub">{error ?? 'Laden…'}</div>}
        {data && events.length === 0 && <div className="tile__sub">Geen afspraken de komende {days} dagen 🎉</div>}
        {[...groups.entries()].map(([day, list]) => (
          <section key={day}>
            <h4>{dayLabel(day, now)}</h4>
            {list.map((e, i) => (
              <div key={i} className={e.busy ? 'agenda__item agenda__item--busy' : 'agenda__item'}>
                <span className="agenda__dot" style={{ background: e.color }} title={e.calendar} />
                <span className="agenda__time">{e.allDay ? 'Hele dag' : new Date(e.start).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="agenda__title">{e.title}{e.location && <small> · {e.location}</small>}</span>
              </div>
            ))}
          </section>
        ))}
        {data?.errors.map((err) => <div key={err} className="error tile__sub">{err}</div>)}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- notifications

function ago(iso: string | null, now: Date) {
  if (!iso) return ''
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'nu'
  if (min < 60) return `${min} min`
  if (min < 24 * 60) return `${Math.round(min / 60)} u`
  return new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
}

export function NotificationsWidget({ widget }: WidgetProps) {
  const count = widget.config.count ?? 5
  const { data, error } = usePolling(() => api.notifications(count), 30_000, [count])
  const now = useNow(60_000)
  return (
    <div className="tile agenda">
      <div className="tile__head"><span className="tile__icon">{widget.config.icon ?? '🔔'}</span><span className="tile__title">{widget.title || 'Meldingen'}</span></div>
      <div className="agenda__list">
        {!data && <div className="tile__sub">{error ?? 'Laden…'}</div>}
        {data?.length === 0 && <div className="tile__sub">Geen meldingen</div>}
        {data?.map((n) => (
          <div key={n.id} className="agenda__item">
            <span className="agenda__time">{ago(n.dateCreated, now)}</span>
            <span className="agenda__title">{n.excerpt.replace(/\*\*/g, '')}{n.ownerName && <small> · {n.ownerName}</small>}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
