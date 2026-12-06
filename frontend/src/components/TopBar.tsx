import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { Dashboard } from '../api/types'
import { useDashboards } from '../store/dashboards'
import { useDevices } from '../store/devices'
import { canFullscreen, enterFullscreen, isStandalone, useIsFullscreen } from '../lib/fullscreen'

interface Props {
  dashboard: Dashboard
  pageSlug: string
  editing: boolean
}

export function TopBar({ dashboard, pageSlug, editing }: Props) {
  const dashboards = useDashboards((s) => s.dashboards) ?? []
  const navigate = useNavigate()
  const live = useDevices((s) => s.live)
  const homeyOnline = useDevices((s) => s.homeyOnline)
  const suffix = editing ? '/edit' : ''
  const fullscreen = useIsFullscreen()
  const offerFullscreen = !editing && !fullscreen && !isStandalone() && canFullscreen()

  const status = !live ? { cls: 'offline', text: 'Geen verbinding met server' }
    : !homeyOnline ? { cls: 'warn', text: 'Homey niet bereikbaar' }
    : { cls: 'ok', text: 'Live' }

  return (
    <header className="topbar">
      {!editing && <Link className="icon-btn" to="/" aria-label="Home" title="Home">🏠</Link>}
      {dashboards.length > 1 ? (
        <select className="topbar__dash" value={dashboard.slug} aria-label="Dashboard"
          onChange={(e) => navigate(`/d/${e.target.value}`)}>
          {dashboards.map((d) => <option key={d.id} value={d.slug}>{d.name}</option>)}
        </select>
      ) : <span className="topbar__dash topbar__dash--single">{dashboard.name}</span>}

      <nav className="topbar__pages">
        {dashboard.pages.map((p) => (
          <NavLink key={p.id} to={`/d/${dashboard.slug}/${p.slug}${suffix}`}
            className={() => `tab ${p.slug === pageSlug ? 'tab--active' : ''}`}>
            {p.name}
          </NavLink>
        ))}
      </nav>

      <span className={`status status--${status.cls}`} title={status.text}>
        <span className="status__dot" /> <span className="status__text">{status.text}</span>
      </span>

      {offerFullscreen && <button className="icon-btn" onClick={enterFullscreen} aria-label="Volledig scherm" title="Volledig scherm">⛶</button>}
      {!editing && <Link className="icon-btn" to="/instellingen" aria-label="Instellingen" title="Instellingen">⚙</Link>}
      {editing
        ? <Link className="btn btn--primary" to={`/d/${dashboard.slug}/${pageSlug}`}>Klaar</Link>
        : <Link className="icon-btn" to={`/d/${dashboard.slug}/${pageSlug}/edit`} aria-label="Bewerken" title="Bewerken">✎</Link>}
    </header>
  )
}
