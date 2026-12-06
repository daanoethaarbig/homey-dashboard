import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/rest'
import type { CalendarResult, GoogleAccount, GoogleCalendar, GoogleStatus } from '../api/types'
import { PinGate } from '../components/PinGate'
import { useSettings } from '../store/settings'

/** Connect Google accounts with OAuth and choose which of their calendars the dashboard shows. */
export function GoogleCalendarPage() {
  return <PinGate cancelTo="/instellingen"><GoogleCalendarSettings /></PinGate>
}

function GoogleCalendarSettings() {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Result of the Google redirect, kept after the query string is cleaned up.
  const [notice] = useState(() => ({ connected: params.get('connected'), error: params.get('error') }))

  const reload = () => api.googleStatus().then(setStatus).catch((e: Error) => setError(e.message))
  useEffect(() => {
    void reload()
    if (params.has('connected') || params.has('error')) setParams({}, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (loginHint?: string) => {
    setBusy(true); setError(null)
    try { window.location.href = (await api.googleConnect(loginHint)).url }
    catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <div className="settings-page">
      <header className="topbar">
        <Link className="icon-btn" to="/instellingen" aria-label="Terug">←</Link>
        <span className="topbar__dash topbar__dash--single">Google Agenda</span>
        <span style={{ flex: 1 }} />
        {error && <span className="error">{error}</span>}
      </header>

      <main className="settings">
        {notice.connected && <div className="notice notice--ok">✓ {notice.connected} is verbonden. Kies hieronder welke agenda's je wilt zien.</div>}
        {notice.error && <div className="notice notice--error">Verbinden mislukt: {notice.error}</div>}

        {!status ? <div className="center muted">{error ?? 'Laden…'}</div> : <>
          <section className="card">
            <h2>Verbinding</h2>
            {!status.configured ? (
              <p>Nog niet ingesteld: de server heeft een eigen Google-client nodig. Volg de stappen hieronder; daarna kun je hier inloggen.</p>
            ) : status.accounts.length === 0 ? (
              <p>Klaar om te verbinden. Log in met het Google-account waarvan je de agenda op het dashboard wilt zien. Het dashboard krijgt alleen <b>leesrechten</b>.</p>
            ) : (
              <p>{status.accounts.length === 1 ? '1 account verbonden.' : `${status.accounts.length} accounts verbonden.`} Je kunt meer accounts toevoegen, bijvoorbeeld van je partner.</p>
            )}
            <RedirectWarning status={status} />
            <button className="btn btn--primary" disabled={!status.configured || busy} onClick={() => connect()}>
              <GoogleMark /> {status.accounts.length ? 'Nog een account verbinden' : 'Verbinden met Google'}
            </button>
          </section>

          {status.accounts.map((a) => (
            <AccountCard key={`${a.email}:${JSON.stringify(a.calendars)}`} account={a} onChanged={reload} onReconnect={() => connect(a.email)} onError={setError} />
          ))}

          {status.accounts.some((a) => a.calendars.some((c) => c.enabled)) && <Preview />}

          <SetupGuide status={status} />
        </>}
      </main>
    </div>
  )
}

function AccountCard({ account, onChanged, onReconnect, onError }: {
  account: GoogleAccount; onChanged: () => Promise<void>; onReconnect: () => void; onError: (e: string | null) => void
}) {
  const [cals, setCals] = useState<GoogleCalendar[]>(account.calendars)
  const [state, setState] = useState<'idle' | 'busy' | 'ok'>('idle')
  const dirty = JSON.stringify(cals) !== JSON.stringify(account.calendars)
  const edit = (id: string, change: Partial<GoogleCalendar>) => setCals(cals.map((c) => (c.id === id ? { ...c, ...change } : c)))

  const run = async (action: () => Promise<void>, flash = false) => {
    setState('busy'); onError(null)
    try {
      await action()
      await onChanged()
      await useSettings.getState().load()
      setState(flash ? 'ok' : 'idle')
      if (flash) setTimeout(() => setState('idle'), 2000)
    } catch (e) { onError((e as Error).message); setState('idle') }
  }

  return (
    <section className="card">
      <div className="gcal-head">
        <h2>{account.email}</h2>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={state === 'busy'} onClick={() => run(() => api.googleRefresh(account.email))} title="Nieuwe of verwijderde agenda's ophalen">↻ Lijst vernieuwen</button>
        <button className="btn" disabled={state === 'busy'} onClick={onReconnect} title="Opnieuw inloggen als de toegang verlopen is">Opnieuw inloggen</button>
        <button className="btn btn--danger" disabled={state === 'busy'} onClick={() => run(() => api.googleDisconnect(account.email))}>Ontkoppelen</button>
      </div>

      {cals.length === 0 && <p className="muted">Geen agenda's gevonden in dit account.</p>}
      {cals.map((c) => (
        <div key={c.id} className="row-edit gcal-row">
          <input type="checkbox" className="gcal-row__check" checked={c.enabled} aria-label={`${c.name} tonen`} onChange={(e) => edit(c.id, { enabled: e.target.checked })} />
          <input type="color" value={c.color} aria-label="Kleur" onChange={(e) => edit(c.id, { color: e.target.value })} />
          <input value={c.name} aria-label="Naam op het dashboard" onChange={(e) => edit(c.id, { name: e.target.value })} className={c.enabled ? '' : 'gcal-row--off'} />
        </div>
      ))}

      <div className="btn-row">
        <button className="btn btn--primary" disabled={!dirty || state === 'busy'} onClick={() => run(() => api.googleSaveCalendars(account.email, cals), true)}>
          {state === 'ok' ? 'Opgeslagen ✓' : 'Opslaan'}
        </button>
        {dirty && <button className="btn" onClick={() => setCals(account.calendars)}>Ongedaan maken</button>}
      </div>
      <small className="muted">Aangevinkte agenda's verschijnen in de agenda-tegel en op de screensaver. Naam en kleur gelden alleen voor het dashboard.</small>
    </section>
  )
}

/** The next appointments as the dashboard sees them, including errors per calendar. */
function Preview() {
  const [data, setData] = useState<CalendarResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fetchEvents = () => api.calendar(7).then((d) => { setData(d); setError(null) }).catch((e: Error) => setError(e.message))
  const load = () => { setData(null); setError(null); void fetchEvents() }
  useEffect(() => { void fetchEvents() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const next = data?.events.filter((e) => (e.allDay ? new Date(e.end + 'T00:00') : new Date(e.end)) > new Date()).slice(0, 6)

  return (
    <section className="card">
      <div className="gcal-head">
        <h2>Test: komende 7 dagen</h2>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={load}>Opnieuw</button>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Laden…</p>}
      {data?.errors.map((e) => <p key={e} className="error">{e}</p>)}
      {next && next.length === 0 && <p className="muted">Geen afspraken gevonden.</p>}
      {next && next.length > 0 && (
        <ul className="gcal-preview">
          {next.map((e, i) => (
            <li key={i}>
              <span className="agenda__dot" style={{ background: e.color }} />
              <span className="gcal-preview__when">{when(e.start, e.allDay)}</span>
              <span>{e.title}</span>
              <small className="muted"> · {e.calendar}</small>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">Nieuwe afspraken verschijnen binnen 5 minuten op de schermen.</small>
    </section>
  )
}

function when(start: string, allDay: boolean) {
  const d = allDay ? new Date(start + 'T00:00') : new Date(start)
  const day = d.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })
  return allDay ? `${day}, hele dag` : `${day} ${d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`
}

/** Google only accepts redirect URIs on localhost or a real domain name, never a LAN IP address or .local name. */
function isUnacceptedHost(host: string) {
  if (host === 'localhost' || host === '127.0.0.1') return false
  return /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || !host.includes('.') || /\.(local|lan|home|internal)$/.test(host)
}

function RedirectWarning({ status }: { status: GoogleStatus }) {
  if (!status.configured) return null
  let host = ''
  try { host = new URL(status.redirectUri).hostname } catch { return null }
  const wrongHost = status.fixedRedirectUri && host !== window.location.hostname
  if (!wrongHost && !isUnacceptedHost(host)) return null
  return (
    <div className="notice notice--warn">
      {wrongHost ? <>
        De redirect-URI is vast ingesteld op <code>{host}</code>, maar je opent het dashboard nu via <code>{window.location.hostname}</code>.
        Na het inloggen stuurt Google je naar <code>{host}</code>. Verbind dus vanaf een browser die het dashboard via dat adres opent.
      </> : <>
        Je opent het dashboard via <code>{host}</code>. Google accepteert geen IP-adressen of lokale namen (.local, .lan) als redirect-URI.
        Verbind één keer vanaf de server zelf via <code>http://localhost:8080</code>, of gebruik een echte domeinnaam (bijv. via een reverse proxy).
        Daarna werkt de agenda op elk scherm, ook via het IP-adres.
      </>}
    </div>
  )
}

function SetupGuide({ status }: { status: GoogleStatus }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(status.redirectUri); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* http: no clipboard */ }
  }
  return (
    <section className="card">
      <details open={!status.configured}>
        <summary>{status.configured ? 'Instellen in Google Cloud (al gedaan)' : 'Instellen in Google Cloud (eenmalig, ±10 minuten)'}</summary>
        <ol className="gcal-steps">
          <li>Ga naar <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">console.cloud.google.com</a> en maak een project aan, bijv. <i>Homey Dashboard</i>.</li>
          <li>Zet de <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Calendar API</a> aan voor dat project.</li>
          <li>
            Ga naar <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">Google Auth Platform</a> en stel het toestemmingsscherm in:
            type <b>Extern</b>, een app-naam en je eigen e-mailadres. Voeg bij <i>Data access</i> de scope <code>…/auth/calendar.readonly</code> toe.
          </li>
          <li>
            Zet bij <i>Audience</i> de publicatiestatus op <b>In productie</b>. In de testmodus verloopt de toegang na 7 dagen.
            Google toont bij het inloggen dan een waarschuwing <i>“Google heeft deze app niet geverifieerd”</i>: kies <i>Geavanceerd → Ga naar … (onveilig)</i>. Dat is normaal voor je eigen app.
          </li>
          <li>
            Maak bij <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Clients</a> een client aan van het type <b>Webapplicatie</b>,
            met als <i>Geautoriseerde omleidings-URI</i>:
            <div className="row-edit gcal-uri">
              <input readOnly value={status.redirectUri} onFocus={(e) => e.target.select()} className="row-edit__wide" />
              <button className="btn" onClick={copy}>{copied ? 'Gekopieerd ✓' : 'Kopiëren'}</button>
            </div>
            {!status.fixedRedirectUri && isUnacceptedHost(window.location.hostname) && <>
              Google weigert dit adres (IP-adres of lokale naam). Gebruik in plaats daarvan
              <code> http://localhost:{window.location.port || '80'}/api/google/callback</code> en verbind vanaf de server zelf.<br />
            </>}
            Open je het dashboard ook via een ander adres en wil je daar inloggen, voeg dan ook dat adres + <code>/api/google/callback</code> toe.
          </li>
          <li>
            Zet de client-ID en het client-secret in <code>.env</code> naast docker-compose.yml en herstart de container (<code>docker compose up -d</code>):
            <pre className="code">GOOGLE_CLIENT_ID=1234…apps.googleusercontent.com{'\n'}GOOGLE_CLIENT_SECRET=GOCSPX-…</pre>
          </li>
          <li>Kom terug op deze pagina en klik op <b>Verbinden met Google</b>.</li>
        </ol>
        <small className="muted block">
          Het dashboard vraagt alleen leesrechten op je agenda's. Het vernieuwingstoken blijft op de server (<code>data/google.json</code>) en komt nooit in de browser.
          Ontkoppelen trekt de toegang ook bij Google in.
        </small>
      </details>
    </section>
  )
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.7 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  )
}
