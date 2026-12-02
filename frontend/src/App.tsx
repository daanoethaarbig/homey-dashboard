import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useDashboards } from './store/dashboards'
import { PageScreen } from './pages/PageScreen'
import { startLive } from './api/signalr'
import { KioskLayer } from './components/Kiosk'
import { SettingsPage } from './pages/SettingsPage'
import { useSettings } from './store/settings'

function FirstPage() {
  const { dash } = useParams()
  const dashboards = useDashboards((s) => s.dashboards)
  const error = useDashboards((s) => s.error)
  if (error) return <div className="center error">Server niet bereikbaar: {error}</div>
  if (!dashboards) return <div className="center muted">Laden…</div>
  const d = dashboards.find((x) => x.slug === dash) ?? dashboards[0]
  if (!d) return <div className="center muted">Nog geen dashboards.</div>
  return <Navigate to={`/d/${d.slug}/${d.pages[0]?.slug ?? 'home'}`} replace />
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
        <Route path="/" element={<FirstPage />} />
        <Route path="/d/:dash" element={<FirstPage />} />
        <Route path="/d/:dash/:page" element={<PageScreen editing={false} />} />
        <Route path="/d/:dash/:page/edit" element={<PageScreen editing />} />
        <Route path="/instellingen" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <KioskLayer />
    </BrowserRouter>
  )
}
