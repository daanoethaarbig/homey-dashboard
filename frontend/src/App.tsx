import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { useDashboards } from './store/dashboards'
import { PageScreen } from './pages/PageScreen'
import { startLive } from './api/signalr'
import { KioskLayer } from './components/Kiosk'
import { SettingsPage } from './pages/SettingsPage'
import { CalendarsPage } from './pages/CalendarsPage'
import { SpotifyPage } from './pages/SpotifyPage'
import { ZoneScreen } from './pages/ZoneScreen'
import { useSettings } from './store/settings'

function FirstPage() {
  const { dash } = useParams()
  const dashboards = useDashboards((s) => s.dashboards)
  const error = useDashboards((s) => s.error)
  if (error) return <div className="center error">Server niet bereikbaar: {error}</div>
  if (!dashboards) return <div className="center muted">Laden…</div>
  const d = dashboards.find((x) => x.slug === dash) ?? dashboards[0]
  if (!d) return <Navigate to="/" replace />
  return <Navigate to={`/d/${d.slug}/${d.pages[0]?.slug ?? 'home'}`} replace />
}

/** The old Google page moved to the combined Agenda's page; keep the OAuth result in the query. */
function LegacyCalendarRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/instellingen/agendas${search}`} replace />
}

export default function App() {
  const load = useDashboards((s) => s.load)
  useEffect(() => {
    void load()
    void useSettings.getState().load()
    void startLive()
  }, [load])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ZoneScreen editing={false} />} />
        <Route path="/edit" element={<ZoneScreen editing />} />
        <Route path="/zone/:zoneId" element={<ZoneScreen editing={false} />} />
        <Route path="/zone/:zoneId/edit" element={<ZoneScreen editing />} />
        <Route path="/d" element={<FirstPage />} />
        <Route path="/d/:dash" element={<FirstPage />} />
        <Route path="/d/:dash/:page" element={<PageScreen editing={false} />} />
        <Route path="/d/:dash/:page/edit" element={<PageScreen editing />} />
        <Route path="/instellingen" element={<SettingsPage />} />
        <Route path="/instellingen/agendas" element={<CalendarsPage />} />
        <Route path="/instellingen/google-agenda" element={<LegacyCalendarRedirect />} />
        <Route path="/instellingen/spotify" element={<SpotifyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <KioskLayer />
    </BrowserRouter>
  )
}
