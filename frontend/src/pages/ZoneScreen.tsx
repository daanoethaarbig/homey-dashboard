import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import type { MoodInfo, ZoneInfo } from '../api/types'
import { PinGate } from '../components/PinGate'
import { useDashboards } from '../store/dashboards'
import { useDevices } from '../store/devices'
import { useHome } from '../store/home'
import { canFullscreen, enterFullscreen, isStandalone, useIsFullscreen } from '../lib/fullscreen'
import { lampenText, turnOffLights } from '../lib/lightsOff'
import {
  devicesByZone, GROUP_LABELS, lightsOnIn, move, pathTo, tapTarget, toggleHidden, zoneContent, zoneStatus, type DeviceGroup,
} from '../lib/zoneTree'
import { Tile } from '../widgets/common'
import { SyntheticWidget } from '../widgets/SyntheticWidget'
import { HomeStrip } from '../components/HomeStrip'

/**
 * The Home (/) and every other Zonescherm (/zone/:zoneId), built live from Homey's zones.
 * The only tuning is hiding and reordering, per tablet, in edit mode (…/edit) behind the PIN.
 */
export function ZoneScreen({ editing }: { editing: boolean }) {
  const { zoneId } = useParams()
  const screen = <ZoneLoader key={zoneId ?? ''} zoneId={zoneId} editing={editing} />
  return editing ? <PinGate cancelTo={zoneUrl(zoneId)}>{screen}</PinGate> : screen
}

const zoneUrl = (zoneId: string | undefined, edit = false) =>
  zoneId ? `/zone/${encodeURIComponent(zoneId)}${edit ? '/edit' : ''}` : edit ? '/edit' : '/'

// Homey is the source: refetch zones, devices and moods when a screen opens, at most once a minute.
const NO_MOODS: MoodInfo[] = []
let lastRefresh = 0
function useLiveHomey() {
  useEffect(() => {
    const force = Date.now() - lastRefresh > 60_000
    if (force) lastRefresh = Date.now()
    void useHome.getState().loadZones(force)
    useDevices.getState().loadDevices(force).catch(() => { /* status shows Homey offline */ })
    if (force || !useDevices.getState().moods) useDevices.getState().loadMoods().catch(() => {})
  }, [])
}

function ZoneLoader({ zoneId, editing }: { zoneId: string | undefined; editing: boolean }) {
  useLiveHomey()
  const tree = useHome((s) => s.tree)
  const error = useHome((s) => s.error)
  const devicesLoaded = useDevices((s) => s.devicesLoaded)

  if (!tree) return <div className="center muted">{error ? <>Homey niet bereikbaar: {error}<br /><Link to="/d">Naar je dashboards</Link></> : 'Laden…'}</div>
  const zone = zoneId ? tree.byId.get(zoneId) : tree.root
  // A zone that no longer exists in Homey: back to the Home.
  if (!zone) return zoneId ? <Navigate to="/" replace /> : <div className="center muted">Geen zones gevonden in Homey.</div>
  if (!devicesLoaded) return <div className="center muted">Laden…</div>
  return <ZoneView zone={zone} isHome={zone.id === tree.root?.id} editing={editing} />
}

function ZoneView({ zone, isHome, editing }: { zone: ZoneInfo; isHome: boolean; editing: boolean }) {
  const tree = useHome((s) => s.tree)!
  const prefs = useHome((s) => s.prefs)
  const setPrefs = useHome((s) => s.setPrefs)
  const devicesMap = useDevices((s) => s.devices)
  const moods = useDevices((s) => s.moods) ?? NO_MOODS
  const devices = useMemo(() => Object.values(devicesMap), [devicesMap])
  const content = useMemo(() => zoneContent(tree, zone.id, devices, moods, prefs, editing), [tree, zone.id, devices, moods, prefs, editing])

  const groups = (['light', 'climate', 'other'] as DeviceGroup[])
    .map((g) => ({ g, items: content.devices.filter((x) => x.widget.group === g) }))
    .filter((x) => x.items.length)

  /** Edit controls for one item in one section (`ids` = that section in display order). */
  const controls = (id: string, ids: string[], hidden: boolean) => editing && (
    <div className="zone-edit">
      <button className="icon-btn" onClick={() => setPrefs(move(prefs, zone.id, ids, id, -1))} disabled={ids[0] === id} aria-label="Eerder">◀</button>
      <button className={`icon-btn ${hidden ? 'zone-edit--off' : ''}`} onClick={() => setPrefs(toggleHidden(prefs, id))}
        aria-label={hidden ? 'Tonen' : 'Verbergen'} title={hidden ? 'Verborgen: tik om te tonen' : 'Verbergen'}>{hidden ? '🚫' : '👁'}</button>
      <button className="icon-btn" onClick={() => setPrefs(move(prefs, zone.id, ids, id, 1))} disabled={ids[ids.length - 1] === id} aria-label="Later">▶</button>
    </div>
  )

  const zoneIds = content.zones.map((z) => z.id)
  const moodIds = content.moods.map((m) => m.mood.id)
  const empty = !content.zones.length && !content.devices.length && !content.moods.length

  return (
    <div className={`screen ${editing ? 'screen--editing' : 'screen--view'}`}>
      <ZoneTopBar zone={zone} editing={editing} />
      {editing && (
        <div className="toolbar">
          <span className="toolbar__hint muted">Verberg met 👁 of verschuif met ◀ ▶. Dit geldt alleen voor dit scherm (deze tablet).</span>
        </div>
      )}
      <main className="content zone">
        {isHome && !editing && <HomeStrip />}
        {isHome && !editing && <HomeInfo />}

        {content.zones.length > 0 && (
          <Section title={isHome ? 'Ruimtes' : 'In deze ruimte'}>
            <div className="zone-grid zone-grid--zones">
              {content.zones.map((z) => {
                const hidden = prefs.hidden.includes(z.id)
                return <div key={z.id} className={`zone-cell ${hidden ? 'zone-cell--hidden' : ''}`}>
                  <ZoneTile zone={z} editing={editing} />
                  {controls(z.id, zoneIds, hidden)}
                </div>
              })}
            </div>
          </Section>
        )}

        {groups.map(({ g, items }) => {
          const ids = items.map((x) => x.device.id)
          return <Section key={g} title={GROUP_LABELS[g]}>
            <div className="zone-grid">
              {items.map(({ device, widget, hidden }) => (
                <div key={device.id} className={`zone-cell zone-cell--${widget.type} ${hidden ? 'zone-cell--hidden' : ''}`}>
                  <SyntheticWidget id={device.id} type={widget.type} config={widget.config} editing={editing} />
                  {controls(device.id, ids, hidden)}
                </div>
              ))}
            </div>
          </Section>
        })}

        {content.moods.length > 0 && (
          <Section title="Sferen">
            <div className="zone-grid zone-grid--moods">
              {content.moods.map(({ mood, hidden }) => (
                <div key={mood.id} className={`zone-cell ${hidden ? 'zone-cell--hidden' : ''}`}>
                  <SyntheticWidget id={mood.id} type="MoodButton" config={{ moodId: mood.id }} editing={editing} />
                  {controls(mood.id, moodIds, hidden)}
                </div>
              ))}
            </div>
          </Section>
        )}

        {empty && <p className="center muted">Hier staat niets{editing ? '' : ' (of alles is verborgen)'}.</p>}

        {isHome && !editing && <DashboardTiles />}
      </main>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="zone-section"><h2 className="zone-section__title">{title}</h2>{children}</section>
}

/** A child-zone tile with its Zonestatus. */
function ZoneTile({ zone, editing }: { zone: ZoneInfo; editing: boolean }) {
  const navigate = useNavigate()
  const tree = useHome((s) => s.tree)!
  const prefs = useHome((s) => s.prefs)
  const devicesMap = useDevices((s) => s.devices)
  const moods = useDevices((s) => s.moods) ?? NO_MOODS
  const values = useDevices((s) => s.values)
  const devices = useMemo(() => Object.values(devicesMap), [devicesMap])
  const byZone = useMemo(() => devicesByZone(devices), [devices])
  const status = useMemo(() => zoneStatus(tree, zone.id, byZone, values, new Set(prefs.hidden)), [tree, zone.id, byZone, values, prefs.hidden])

  const parts: ReactNode[] = []
  if (status.alarm) parts.push(<span key="a" className="zone-status__alarm">🚨 Alarm</span>)
  if (status.lightsOn) parts.push(<span key="l">💡 {status.lightsOn} aan</span>)
  if (status.temperature !== null) parts.push(<span key="t">🌡️ {status.temperature.toLocaleString('nl-NL')}°</span>)
  if (status.open) parts.push(<span key="o">🚪 {status.open} open</span>)
  if (status.motion) parts.push(<span key="m">🏃 Beweging</span>)

  return (
    <Tile icon={zoneIcon(zone)} title={zone.name} active={status.lightsOn > 0}
      className={`tile--nav zone-tile ${status.alarm ? 'tile--alarm' : ''}`}
      onClick={editing ? undefined : () => navigate(zoneUrl(tapTarget(tree, zone.id, devices, moods, prefs)))}>
      <div className="zone-status">{parts.length ? parts : <span className="muted">Alles rustig</span>}</div>
    </Tile>
  )
}

const ZONE_ICONS: Record<string, string> = {
  home: '🏠', floor: '🏢', livingRoom: '🛋️', kitchen: '🍳', bedroom: '🛏️', bedroomSingle: '🛏️', bedroomDouble: '🛏️',
  bedroomKids: '🧸', bathroom: '🛁', toilet: '🚽', garden: '🌳', garage: '🚗', office: '💻', hallway: '🚪',
  laundryRoom: '🧺', basement: '🪜', attic: '🏚️', shed: '🛖', terrace: '☀️', diningRoom: '🍽️',
  groundFloor: '🏢', firstFloor: '🏢', secondFloor: '🏢', topFloor: '🏚️', carport: '🚗', entrance: '🚪',
  pantry: '🥫', gardenShed: '🛖', fuseBox: '⚡', studyRoom: '📚', playRoom: '🧸', gym: '🏋️', pool: '🏊',
}
function zoneIcon(z: ZoneInfo) {
  return (z.icon && ZONE_ICONS[z.icon]) || '🚪'
}

/** Clock, weather, agenda and notifications at the top of the Home. */
function HomeInfo() {
  return (
    <div className="home-info">
      <div className="zone-cell home-info__clock"><SyntheticWidget id="home:clock" type="Clock" config={{}} editing={false} /></div>
      <div className="zone-cell home-info__weather"><SyntheticWidget id="home:weather" type="Weather" config={{}} editing={false} /></div>
      <div className="zone-cell home-info__calendar"><SyntheticWidget id="home:calendar" type="Calendar" config={{ days: 3 }} editing={false} /></div>
      <div className="zone-cell home-info__notifications"><SyntheticWidget id="home:notifications" type="Notifications" config={{ count: 4 }} editing={false} /></div>
    </div>
  )
}

/** A tile for every hand-made Dashboard. */
function DashboardTiles() {
  const dashboards = useDashboards((s) => s.dashboards) ?? []
  const navigate = useNavigate()
  if (!dashboards.length) return null
  return (
    <Section title="Dashboards">
      <div className="zone-grid zone-grid--moods">
        {dashboards.map((d) => (
          <div key={d.id} className="zone-cell">
            <Tile icon="🗂️" title={d.name} className="tile--nav" onClick={() => navigate(`/d/${d.slug}`)} />
          </div>
        ))}
      </div>
    </Section>
  )
}

/** Kruimelpad, connection status, settings and edit. */
/** "Lampen uit" for this zone and everything below it; only shown while a light is on. Asks first on the Home (whole house). */
function LightsOffButton({ zone, isHome }: { zone: ZoneInfo; isHome: boolean }) {
  const tree = useHome((s) => s.tree)!
  const hiddenList = useHome((s) => s.prefs.hidden)
  const devicesMap = useDevices((s) => s.devices)
  const values = useDevices((s) => s.values)
  const [failed, setFailed] = useState(0)
  const ids = useMemo(() => lightsOnIn(tree, zone.id, devicesByZone(Object.values(devicesMap)), values, new Set(hiddenList)),
    [tree, zone.id, devicesMap, values, hiddenList])
  // Lights that did not respond are set back to "on", so the button stays: show the message next to it.
  const message = failed > 0 && <span className="error">{lampenText(failed)} reageerde{failed === 1 ? '' : 'n'} niet</span>
  if (!ids.length) return message || null
  const run = async () => {
    if (isHome && !confirm(`${lampenText(ids.length)} uitzetten?`)) return
    setFailed(0)
    setFailed((await turnOffLights(ids)).failed.length)
  }
  return <>{message}<button className="btn lights-off" onClick={() => void run()} title={`${lampenText(ids.length)} aan`}>💡 Lampen uit</button></>
}

function ZoneTopBar({ zone, editing }: { zone: ZoneInfo; editing: boolean }) {
  const tree = useHome((s) => s.tree)!
  const live = useDevices((s) => s.live)
  const homeyOnline = useDevices((s) => s.homeyOnline)
  const fullscreen = useIsFullscreen()
  const offerFullscreen = !editing && !fullscreen && !isStandalone() && canFullscreen()
  const path = pathTo(tree, zone.id)
  const rootId = tree.root?.id
  const urlOf = (z: ZoneInfo) => zoneUrl(z.id === rootId ? undefined : z.id)
  const editUrlOf = (z: ZoneInfo) => (z.id === rootId ? '/edit' : zoneUrl(z.id, true))

  const status = !live ? { cls: 'offline', text: 'Geen verbinding met server' }
    : !homeyOnline ? { cls: 'warn', text: 'Homey niet bereikbaar' }
    : { cls: 'ok', text: 'Live' }

  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Kruimelpad">
        {path.map((z, i) => (
          <span key={z.id} className="crumbs__item">
            {i > 0 && <span className="crumbs__sep">›</span>}
            {i === path.length - 1
              ? <b>{i === 0 ? <>🏠 <span className="crumbs__home">{z.name}</span></> : z.name}</b>
              : <Link to={editing ? editUrlOf(z) : urlOf(z)}>{i === 0 ? <>🏠 <span className="crumbs__home">{z.name}</span></> : z.name}</Link>}
          </span>
        ))}
      </nav>
      <span className={`status status--${status.cls}`} title={status.text}>
        <span className="status__dot" /> <span className="status__text">{status.text}</span>
      </span>
      {!editing && <LightsOffButton zone={zone} isHome={zone.id === rootId} />}
      {offerFullscreen && <button className="icon-btn" onClick={enterFullscreen} aria-label="Volledig scherm" title="Volledig scherm">⛶</button>}
      {!editing && <Link className="icon-btn" to="/instellingen" aria-label="Instellingen" title="Instellingen">⚙</Link>}
      {editing
        ? <Link className="btn btn--primary" to={urlOf(zone)}>Klaar</Link>
        : <Link className="icon-btn" to={editUrlOf(zone)} aria-label="Verbergen en volgorde" title="Verbergen en volgorde">✎</Link>}
    </header>
  )
}
