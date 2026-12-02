import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../api/rest'
import type { CalendarEvent, CapValue } from '../api/types'
import { useNow, usePolling } from '../lib/hooks'
import { playChime, startAlarmSound } from '../lib/sound'
import { weatherIcon, weatherLabel } from '../lib/weather'
import { streamUrl, useCameras } from '../store/cameras'
import { useDevices } from '../store/devices'
import { usePopup } from '../store/popup'
import { inTimeRange, useSettings } from '../store/settings'
import { useTimers } from '../store/timers'
import { upcomingEvents, useWeather } from '../widgets/InfoWidgets'

/**
 * Everything that makes a wall tablet behave like a Nest Hub. Timers/alarms ring on every screen;
 * the screensaver, night mode and automatic camera pop-ups only on screens marked as wall screen (kiosk).
 */
export function KioskLayer() {
  const kiosk = useSettings((s) => s.kiosk)
  return <>
    <RingOverlay />
    <PopupLayer />
    {kiosk && <>
      <Screensaver />
      <NightOverlay />
      <PopupRuleWatcher />
    </>}
  </>
}

// ---------------------------------------------------------------- timers & alarms

function RingOverlay() {
  const ringing = useTimers((s) => s.ringing)
  const tick = useTimers((s) => s.tick)
  const dismiss = useTimers((s) => s.dismiss)
  const snooze = useTimers((s) => s.snooze)
  const now = useNow(1000)

  useEffect(() => {
    tick(new Date())
    const id = window.setInterval(() => tick(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [tick])

  const active = ringing.length > 0
  useEffect(() => (active ? startAlarmSound() : undefined), [active])

  if (!active) return null
  const r = ringing[0]
  return (
    <div className="overlay overlay--ring" role="alertdialog" aria-label={r.label}>
      <div className="ring">
        <div className="ring__icon">{r.kind === 'timer' ? '⏲️' : '⏰'}</div>
        <div className="ring__label">{r.label}</div>
        <div className="ring__sub">{r.kind === 'timer' ? 'Timer is afgelopen' : now.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</div>
        <div className="ring__buttons">
          <button className="btn" onClick={() => snooze(r.key, r.kind === 'timer' ? 1 : 9)}>{r.kind === 'timer' ? '+1 min' : 'Snooze 9 min'}</button>
          <button className="btn btn--primary" onClick={() => dismiss(r.key)}>Stop</button>
        </div>
        {ringing.length > 1 && <small className="muted">nog {ringing.length - 1} andere</small>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- screensaver

const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

function Screensaver() {
  const cfg = useSettings((s) => s.settings?.screensaver)
  const { pathname } = useLocation()
  const blocked = pathname.endsWith('/edit') || pathname.startsWith('/instellingen')
  const [idle, setIdle] = useState(false)
  const last = useRef(0)

  useEffect(() => {
    last.current = Date.now()
    const mark = () => { last.current = Date.now() }
    for (const e of ACTIVITY) window.addEventListener(e, mark, { capture: true, passive: true })
    return () => { for (const e of ACTIVITY) window.removeEventListener(e, mark, { capture: true }) }
  }, [])

  const enabled = !!cfg?.enabled && !blocked
  const idleMs = (cfg?.idleMinutes ?? 3) * 60_000
  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => { if (Date.now() - last.current >= idleMs) setIdle(true) }, 5000)
    return () => window.clearInterval(id)
  }, [enabled, idleMs])

  // A camera pop-up wakes the screen.
  useEffect(() => usePopup.subscribe((s) => { if (s.popup) { last.current = Date.now(); setIdle(false) } }), [])

  if (!enabled || !idle) return null
  // Dismiss on click (not pointerdown): the whole tap is swallowed and does not reach the tile below.
  return <div className="overlay overlay--saver" onClick={(e) => { e.stopPropagation(); last.current = Date.now(); setIdle(false) }}>
    <SaverContent showPhotos={!!cfg?.showPhotos} photoSeconds={cfg?.photoSeconds ?? 20} />
  </div>
}

function SaverContent({ showPhotos, photoSeconds }: { showPhotos: boolean; photoSeconds: number }) {
  const now = useNow(1000)
  const { data: weather } = useWeather()
  const hasCalendars = useSettings((s) => (s.settings?.calendars.length ?? 0) > 0)
  const { data: calendar } = usePolling(hasCalendars ? () => api.calendar(2) : null, 5 * 60_000, [hasCalendars])
  const { data: photos } = usePolling(showPhotos ? api.photos : null, 30 * 60_000, [showPhotos])
  const photo = photos?.length ? photos[Math.floor(now.getTime() / (photoSeconds * 1000)) % photos.length] : null
  const next: CalendarEvent | undefined = upcomingEvents(calendar?.events ?? [], now)[0]
  // Shift the content a little every minute against burn-in on OLED/AMOLED tablets.
  const m = now.getMinutes()
  const shift = { transform: `translate(${(m % 5) * 6 - 12}px, ${(Math.floor(m / 5) % 4) * 6 - 9}px)` }

  return <>
    {photo && <img key={photo} className="saver__photo" src={`/api/photos/${encodeURIComponent(photo)}`} alt="" />}
    <div className={`saver ${photo ? 'saver--photo' : ''}`} style={shift}>
      <div className="saver__time">{now.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</div>
      <div className="saver__date">{now.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      {weather && (
        <div className="saver__weather">
          {weatherIcon(weather.current.code, weather.current.isDay)} {Math.round(weather.current.temperature)}° · {weatherLabel(weather.current.code)}
          {weather.daily[0] && <span className="muted"> · ↑{Math.round(weather.daily[0].max)}° ↓{Math.round(weather.daily[0].min)}°</span>}
        </div>
      )}
      {next && (
        <div className="saver__event">
          <span className="agenda__dot" style={{ background: next.color }} />
          {next.allDay ? 'Vandaag' : new Date(next.start).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })} · {next.title}
        </div>
      )}
      <small className="saver__hint">Tik om verder te gaan</small>
    </div>
  </>
}

// ---------------------------------------------------------------- night mode

function NightOverlay() {
  const night = useSettings((s) => s.settings?.nightMode)
  const now = useNow(30_000)
  if (!night?.enabled || !inTimeRange(now, night.start, night.end)) return null
  return <div className="overlay overlay--night" style={{ opacity: Math.min(0.9, 1 - night.brightness) }} aria-hidden />
}

// ---------------------------------------------------------------- camera pop-up

function PopupLayer() {
  const popup = usePopup((s) => s.popup)
  const close = usePopup((s) => s.close)
  const info = useCameras((s) => s.info)
  const load = useCameras((s) => s.load)
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!popup) return
    if (popup.sound) playChime()
    const id = window.setTimeout(close, Math.max(0, popup.until - Date.now()))
    return () => window.clearTimeout(id)
  }, [popup, close])

  if (!popup) return null
  return (
    <div className="overlay overlay--popup" role="dialog" aria-label={popup.title ?? popup.stream}>
      <div className="popup__title">{popup.title ?? popup.stream}</div>
      <button className="icon-btn popup__close" onClick={close} aria-label="Sluiten">✕</button>
      {info?.baseUrl
        ? <iframe className="popup__media" src={streamUrl(info.baseUrl, popup.stream)} title={popup.title ?? popup.stream} allow="autoplay; fullscreen" />
        : <div className="center muted">{info ? 'go2rtc is niet ingesteld' : 'Laden…'}</div>}
    </div>
  )
}

/** Watches the device values for the pop-up rules: a doorbell/motion capability going to "true" opens the camera. */
function PopupRuleWatcher() {
  const rules = useSettings((s) => s.settings?.popups)
  useEffect(() => {
    if (!rules?.length) return
    const lastShown = new Map<string, number>()
    const truthy = (v: CapValue | undefined) => v === true || (typeof v === 'number' && v > 0)
    return useDevices.subscribe((s, prev) => {
      for (const r of rules) {
        if (!r.deviceId || !r.capability || !r.stream) continue
        const before = prev.values[r.deviceId]?.[r.capability]
        const after = s.values[r.deviceId]?.[r.capability]
        // `before === undefined` is the first snapshot after (re)connect: not an event.
        if (before === undefined || truthy(before) || !truthy(after)) continue
        if (Date.now() - (lastShown.get(r.id) ?? 0) < 20_000) continue
        lastShown.set(r.id, Date.now())
        usePopup.getState().show({ stream: r.stream, title: r.name || undefined, seconds: r.seconds, sound: r.sound })
      }
    })
  }, [rules])
  return null
}
