import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/rest'
import type { AppSettings, GeoResult, PopupRule } from '../api/types'
import { PinGate } from '../components/PinGate'
import { useCameras } from '../store/cameras'
import { useDevices } from '../store/devices'
import { usePopup } from '../store/popup'
import { useSettings } from '../store/settings'

const COLORS = ['#4f8cff', '#3ecf8e', '#f5b942', '#f2555a', '#b07cff', '#2ec4c4']
const uid = () => Math.random().toString(36).slice(2, 9)

export function SettingsPage() {
  return <PinGate cancelTo="/"><SettingsForm /></PinGate>
}

function SettingsForm() {
  const [s, setS] = useState<AppSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<'idle' | 'busy' | 'ok'>('idle')
  const kiosk = useSettings((x) => x.kiosk)
  const setKiosk = useSettings((x) => x.setKiosk)

  // Load fresh with the PIN header so the private calendar links are included.
  useEffect(() => { api.settings().then(setS).catch((e: Error) => setError(e.message)) }, [])

  if (!s) return <div className="center muted">{error ?? 'Laden…'}</div>
  const patch = <K extends keyof AppSettings>(key: K, value: Partial<AppSettings[K]>) =>
    setS({ ...s, [key]: Array.isArray(value) ? value : { ...(s[key] as object), ...value } })

  const save = async () => {
    setSaved('busy'); setError(null)
    try {
      setS(await api.saveSettings(s))
      await useSettings.getState().load()
      setSaved('ok'); setTimeout(() => setSaved('idle'), 2000)
    } catch (e) { setError((e as Error).message); setSaved('idle') }
  }

  return (
    <div className="settings-page">
      <header className="topbar">
        <Link className="icon-btn" to="/" aria-label="Terug">←</Link>
        <span className="topbar__dash topbar__dash--single">Instellingen</span>
        <span style={{ flex: 1 }} />
        {error && <span className="error">{error}</span>}
        <button className="btn btn--primary" onClick={save} disabled={saved === 'busy'}>{saved === 'ok' ? 'Opgeslagen ✓' : 'Opslaan'}</button>
      </header>

      <main className="settings">
        <section className="card">
          <h2>Dit scherm</h2>
          <label className="field field--check">
            <input type="checkbox" checked={kiosk} onChange={(e) => setKiosk(e.target.checked)} />
            <span>Dit apparaat is een wandscherm</span>
          </label>
          <small className="muted">Alleen op wandschermen verschijnen de screensaver, de nachtmodus en camera-pop-ups. Dit wordt per apparaat in de browser onthouden en hoeft niet opgeslagen te worden. Timers en wekkers werken op elk scherm.</small>
        </section>

        <section className="card">
          <h2>Screensaver</h2>
          <label className="field field--check">
            <input type="checkbox" checked={s.screensaver.enabled} onChange={(e) => patch('screensaver', { enabled: e.target.checked })} />
            <span>Klok tonen als het scherm niet gebruikt wordt</span>
          </label>
          <div className="field-row">
            <label className="field"><span>Na (minuten)</span>
              <input type="number" min={1} max={240} value={s.screensaver.idleMinutes} onChange={(e) => patch('screensaver', { idleMinutes: Number(e.target.value) })} /></label>
            <label className="field"><span>Foto wisselen (seconden)</span>
              <input type="number" min={5} max={3600} value={s.screensaver.photoSeconds} onChange={(e) => patch('screensaver', { photoSeconds: Number(e.target.value) })} /></label>
          </div>
          <label className="field field--check">
            <input type="checkbox" checked={s.screensaver.showPhotos} onChange={(e) => patch('screensaver', { showPhotos: e.target.checked })} />
            <span>Fotolijst: foto's op de achtergrond</span>
          </label>
          {s.screensaver.showPhotos && <PhotoInfo />}
        </section>

        <section className="card">
          <h2>Nachtmodus</h2>
          <label className="field field--check">
            <input type="checkbox" checked={s.nightMode.enabled} onChange={(e) => patch('nightMode', { enabled: e.target.checked })} />
            <span>Scherm 's nachts dimmen</span>
          </label>
          <div className="field-row">
            <label className="field"><span>Van</span><input type="time" value={s.nightMode.start} onChange={(e) => patch('nightMode', { start: e.target.value })} /></label>
            <label className="field"><span>Tot</span><input type="time" value={s.nightMode.end} onChange={(e) => patch('nightMode', { end: e.target.value })} /></label>
          </div>
          <label className="field"><span>Helderheid: {Math.round(s.nightMode.brightness * 100)}%</span>
            <input className="slider" type="range" min={0.1} max={1} step={0.05} value={s.nightMode.brightness} onChange={(e) => patch('nightMode', { brightness: Number(e.target.value) })} /></label>
          <small className="muted">Een browser kan de echte schermhelderheid niet regelen; er wordt een donkere laag over het scherm gelegd. Combineer dit eventueel met de nachtstand van de tablet zelf.</small>
        </section>

        <section className="card">
          <h2>Weer</h2>
          <WeatherLocation value={s.weather} onChange={(w) => patch('weather', w)} />
        </section>

        <section className="card">
          <h2>Stroomprijs</h2>
          <label className="field"><span>Opslag (€/kWh)</span>
            <input type="number" step={0.001} min={-1} max={2} value={s.energyPrice?.markup ?? 0}
              onChange={(e) => patch('energyPrice', { markup: Number(e.target.value) || 0 })} /></label>
          <small className="muted block">Energiebelasting + inkoopvergoeding van je leverancier. Bij 0 zie je de kale beursprijs incl. btw. Prijzen van EnergyZero (gratis, geen account nodig).</small>
        </section>

        <section className="card">
          <h2>Muziek</h2>
          <Link className="btn gcal-link" to="/instellingen/spotify">🎧 Spotify verbinden (afspelen op elke speaker) →</Link>
          <small className="muted block">Daarna zet je een Speaker-tegel op <i>Bron: Spotify</i>.</small>
        </section>

        <section className="card">
          <h2>Agenda's</h2>
          <Link className="btn gcal-link" to="/instellingen/google-agenda">📅 Google Agenda verbinden (inloggen met Google) →</Link>
          <p className="muted">Of voeg een agenda toe met een iCal-link:</p>
          {s.calendars.map((c, i) => (
            <div key={i} className="row-edit">
              <input type="color" value={c.color} aria-label="Kleur" onChange={(e) => patch('calendars', s.calendars.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} />
              <input placeholder="Naam" value={c.name} onChange={(e) => patch('calendars', s.calendars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="row-edit__wide" placeholder="https://… .ics" value={c.url} onChange={(e) => patch('calendars', s.calendars.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
              <button className="icon-btn" aria-label="Verwijderen" onClick={() => patch('calendars', s.calendars.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <button className="btn" onClick={() => patch('calendars', [...s.calendars, { name: '', url: '', color: COLORS[s.calendars.length % COLORS.length] }])}>＋ Agenda</button>
          <small className="muted block">Google Agenda: Instellingen → je agenda → <i>Geheim adres in iCal-indeling</i>. iCloud: deel de agenda openbaar en kopieer de webcal-link. De links zijn privé en worden alleen met de editor-pincode getoond.</small>
        </section>

        <section className="card">
          <h2>Afvalkalender</h2>
          <label className="field"><span>iCal-adres</span>
            <input placeholder="https://… .ics of webcal://…" value={s.waste?.calendarUrl ?? ''}
              onChange={(e) => patch('waste', { calendarUrl: e.target.value })} /></label>
          <small className="muted block">De meeste gemeenten en afvalwijzers bieden de ophaalkalender als iCal-link (vaak "toevoegen aan agenda"). De titel van elke afspraak wordt het afvaltype. De link is privé en wordt alleen met de editor-pincode getoond.</small>
        </section>

        <section className="card">
          <h2>Camera-pop-ups</h2>
          <p className="muted">Toon een camera op de wandschermen zodra er iemand aanbelt of beweging is.</p>
          {s.popups.map((r) => (
            <PopupRuleRow key={r.id} rule={r}
              onChange={(nr) => patch('popups', s.popups.map((x) => (x.id === r.id ? nr : x)))}
              onDelete={() => patch('popups', s.popups.filter((x) => x.id !== r.id))} />
          ))}
          <button className="btn" onClick={() => patch('popups', [...s.popups, { id: uid(), name: 'Deurbel', deviceId: '', capability: '', stream: '', seconds: 30, sound: true }])}>＋ Regel</button>
          <details className="block">
            <summary>Vanuit een Homey-flow</summary>
            <p className="muted">Gebruik in een flow de kaart <i>HTTP-verzoek</i> (bijv. met de app HTTP request flow cards) en stuur een POST naar:</p>
            <pre className="code">POST {window.location.origin}/api/display/popup{'\n'}Content-Type: application/json{'\n\n'}{'{ "stream": "voordeur", "seconds": 30, "title": "Deurbel" }'}</pre>
          </details>
        </section>
      </main>
    </div>
  )
}

function PhotoInfo() {
  const [photos, setPhotos] = useState<string[] | null>(null)
  useEffect(() => { api.photos().then(setPhotos).catch(() => setPhotos([])) }, [])
  if (!photos) return null
  return <small className="muted block">
    {photos.length ? `${photos.length} foto's gevonden.` : 'Nog geen foto\'s gevonden.'} Zet .jpg/.png/.webp-bestanden in de map <code>photos</code> naast docker-compose.yml (in Docker: <code>/photos</code>).
  </small>
}

function WeatherLocation({ value, onChange }: { value: AppSettings['weather']; onChange: (w: AppSettings['weather']) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<GeoResult[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const search = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    try { setResults(await api.geocode(q)) } catch (err) { setError((err as Error).message) }
  }
  return <>
    <p>{value.latitude != null ? <>Locatie: <b>{value.locationName ?? `${value.latitude}, ${value.longitude}`}</b></> : <span className="muted">Nog geen locatie gekozen.</span>}</p>
    <form className="row-edit" onSubmit={search}>
      <input className="row-edit__wide" placeholder="Zoek je woonplaats" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="btn" disabled={q.trim().length < 2}>Zoeken</button>
    </form>
    {error && <p className="error">{error}</p>}
    {results?.length === 0 && <p className="muted">Niets gevonden.</p>}
    {results && results.length > 0 && (
      <div className="pick-list">
        {results.map((r) => (
          <button key={`${r.latitude},${r.longitude}`} className="btn" onClick={() => { onChange({ latitude: r.latitude, longitude: r.longitude, locationName: r.name }); setResults(null); setQ('') }}>
            {r.name}<small className="muted"> {[r.region, r.country].filter(Boolean).join(', ')}</small>
          </button>
        ))}
      </div>
    )}
    <small className="muted block">Weerdata van Open-Meteo (gratis, geen account nodig).</small>
  </>
}

function PopupRuleRow({ rule, onChange, onDelete }: { rule: PopupRule; onChange: (r: PopupRule) => void; onDelete: () => void }) {
  const devices = useDevices((s) => s.devices)
  const variables = useDevices((s) => s.variables)
  const loadDevices = useDevices((s) => s.loadDevices)
  const loadVariables = useDevices((s) => s.loadVariables)
  const cameras = useCameras((s) => s.info)
  const loadCameras = useCameras((s) => s.load)
  useEffect(() => { void loadDevices().catch(() => {}); void loadVariables().catch(() => {}); void loadCameras() }, [loadDevices, loadVariables, loadCameras])

  // Devices with a boolean "event" capability: doorbells, motion sensors, buttons...
  const candidates = useMemo(() => Object.values(devices)
    .filter((d) => d.capabilities.some((c) => c.type === 'boolean'))
    .sort((a, b) => a.name.localeCompare(b.name)), [devices])
  const boolVars = variables?.filter((v) => v.type === 'boolean') ?? []
  const isVar = rule.deviceId.startsWith('var:')
  const device = devices[rule.deviceId]
  const caps = device?.capabilities.filter((c) => c.type === 'boolean') ?? []

  const pickSource = (id: string) => {
    if (id.startsWith('var:')) return onChange({ ...rule, deviceId: id, capability: 'value' })
    const d = devices[id]
    const bools = d?.capabilities.filter((c) => c.type === 'boolean') ?? []
    const best = bools.find((c) => /doorbell|alarm_generic|alarm_motion|button/.test(c.id)) ?? bools[0]
    onChange({ ...rule, deviceId: id, capability: best?.id ?? '' })
  }

  return (
    <div className="popup-rule">
      <div className="row-edit">
        <input placeholder="Naam" value={rule.name} onChange={(e) => onChange({ ...rule, name: e.target.value })} />
        <button className="btn" onClick={() => rule.stream && usePopup.getState().show({ stream: rule.stream, title: rule.name, seconds: rule.seconds, sound: rule.sound })} disabled={!rule.stream}>Test</button>
        <button className="icon-btn" aria-label="Verwijderen" onClick={onDelete}>✕</button>
      </div>
      <div className="field-row">
        <label className="field"><span>Als dit apparaat</span>
          <select value={rule.deviceId} onChange={(e) => pickSource(e.target.value)}>
            <option value="">— kies —</option>
            <optgroup label="Apparaten">{candidates.map((d) => <option key={d.id} value={d.id}>{d.name}{d.zoneName ? ` (${d.zoneName})` : ''}</option>)}</optgroup>
            {boolVars.length > 0 && <optgroup label="Variabelen (ja/nee)">{boolVars.map((v) => <option key={v.id} value={`var:${v.id}`}>{v.name}</option>)}</optgroup>}
          </select>
        </label>
        {!isVar && (
          <label className="field"><span>aan gaat</span>
            <select value={rule.capability} onChange={(e) => onChange({ ...rule, capability: e.target.value })}>
              {caps.length === 0 && <option value="">—</option>}
              {caps.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.id})</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="field-row">
        <label className="field"><span>toon camera</span>
          <select value={rule.stream} onChange={(e) => onChange({ ...rule, stream: e.target.value })}>
            <option value="">— kies —</option>
            {cameras?.streams.map((st) => <option key={st} value={st}>{st}</option>)}
            {rule.stream && !cameras?.streams.includes(rule.stream) && <option value={rule.stream}>{rule.stream}</option>}
          </select>
        </label>
        <label className="field"><span>seconden</span>
          <input type="number" min={5} max={600} value={rule.seconds} onChange={(e) => onChange({ ...rule, seconds: Number(e.target.value) })} /></label>
        <label className="field field--check"><input type="checkbox" checked={rule.sound} onChange={(e) => onChange({ ...rule, sound: e.target.checked })} /><span>gong</span></label>
      </div>
    </div>
  )
}
