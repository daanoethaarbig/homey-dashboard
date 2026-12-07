import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/rest'
import type { AppSettings, CalendarDisplay, CalendarResult, GoogleAccount, GoogleCalendar, GoogleStatus, MicrosoftStatus } from '../api/types'
import { PinGate } from '../components/PinGate'
import { noticeText, parseCalendarNotice } from '../lib/calendarNotice'
import { finishOAuthPopup, onOAuthResult, startOAuthLogin } from '../lib/oauthPopup'
import { useSettings } from '../store/settings'

const COLORS = ['#4f8cff', '#3ecf8e', '#f5b942', '#f2555a', '#b07cff', '#2ec4c4']

type Status = GoogleStatus | MicrosoftStatus

/** Everything that differs between the Google and the Microsoft account section. */
interface Provider {
  id: 'google' | 'microsoft'
  /** Section title and the name used in sentences. */
  title: string
  accountKind: string
  connectLabel: string
  mark: ReactNode
  status: () => Promise<Status>
  connect: (loginHint?: string) => Promise<{ url: string }>
  save: (email: string, calendars: GoogleCalendar[]) => Promise<void>
  refresh: (email: string) => Promise<void>
  disconnect: (email: string) => Promise<void>
  /** A warning about the address the dashboard is opened on, or null. */
  warning: (status: Status) => ReactNode
  guide: (status: Status) => ReactNode
}

/** Connect Google and Outlook accounts with OAuth, choose their calendars, and manage iCal links. */
export function CalendarsPage() {
  // Inside the login popup the callback lands here: pass the result to the opener and close.
  const [inPopup] = useState(() => finishOAuthPopup(window.location.search))
  if (inPopup) return <div className="center muted">Klaar. Je kunt dit venster sluiten.</div>
  return <PinGate cancelTo="/instellingen"><CalendarsSettings /></PinGate>
}

function CalendarsSettings() {
  const [params, setParams] = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  // Result of the OAuth login (popup message, or redirect when the popup was blocked), kept after the query string is cleaned up.
  const [notice, setNotice] = useState(() => noticeText(parseCalendarNotice(params)))
  const [anyEnabled, setAnyEnabled] = useState<Record<string, boolean>>({})
  // Bumped when a popup login finishes, so the account sections reload.
  const [loginCount, setLoginCount] = useState(0)

  useEffect(() => {
    if (params.has('connected') || params.has('error') || params.has('provider')) setParams({}, { replace: true })
    return onOAuthResult((query) => {
      setNotice(noticeText(parseCalendarNotice(new URLSearchParams(query))))
      setLoginCount((n) => n + 1)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="settings-page">
      <header className="topbar">
        <Link className="icon-btn" to="/instellingen" aria-label="Terug">←</Link>
        <span className="topbar__dash topbar__dash--single">Agenda's</span>
        <span style={{ flex: 1 }} />
        {error && <span className="error">{error}</span>}
      </header>

      <main className="settings">
        {notice.ok && <div className="notice notice--ok">{notice.ok}</div>}
        {notice.error && <div className="notice notice--error">{notice.error}</div>}

        <ProviderSection key={`google:${loginCount}`} provider={GOOGLE} onError={setError} onEnabled={(v) => setAnyEnabled((a) => ({ ...a, google: v }))} />
        <ProviderSection key={`microsoft:${loginCount}`} provider={MICROSOFT} onError={setError} onEnabled={(v) => setAnyEnabled((a) => ({ ...a, microsoft: v }))} />
        <ICalSection onError={setError} />
        {(anyEnabled.google || anyEnabled.microsoft) && <Preview />}
      </main>
    </div>
  )
}

/** One provider: connection card, an account card per account and the setup guide. */
function ProviderSection({ provider: p, onError, onEnabled }: { provider: Provider; onError: (e: string | null) => void; onEnabled: (any: boolean) => void }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = () => p.status().then((s) => { setStatus(s); onEnabled(s.accounts.some((a) => a.calendars.some((c) => c.enabled))) }).catch((e: Error) => onError(e.message))
  useEffect(() => { void reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (loginHint?: string) => {
    setBusy(true); onError(null)
    try {
      // null = popup blocked and this tab is going to the login page: stay busy until it leaves.
      if (await startOAuthLogin(async () => (await p.connect(loginHint)).url)) setBusy(false)
    }
    catch (e) { onError((e as Error).message); setBusy(false) }
  }

  if (!status) return <section className="card"><h2>{p.title}</h2><p className="muted">Laden…</p></section>

  return <>
    <section className="card">
      <h2>{p.title}</h2>
      {!status.configured ? (
        <p>Nog niet ingesteld: de server heeft een eigen {p.id === 'google' ? 'Google' : 'Microsoft'}-client nodig. Volg de stappen hieronder; daarna kun je hier inloggen.</p>
      ) : status.accounts.length === 0 ? (
        <p>Klaar om te verbinden. Log in met het {p.accountKind} waarvan je de agenda op het dashboard wilt zien. Het dashboard krijgt alleen <b>leesrechten</b>.</p>
      ) : (
        <p>{status.accounts.length === 1 ? '1 Agenda-account verbonden.' : `${status.accounts.length} Agenda-accounts verbonden.`} Je kunt meer accounts toevoegen, bijvoorbeeld van je partner.</p>
      )}
      {status.configured && p.warning(status)}
      <button className="btn btn--primary" disabled={!status.configured || busy} onClick={() => connect()}>
        {p.mark} {status.accounts.length ? 'Nog een account verbinden' : p.connectLabel}
      </button>
    </section>

    {status.accounts.map((a) => (
      <AccountCard key={`${a.email}:${JSON.stringify(a.calendars)}:${a.loginLost}`} provider={p} account={a} onChanged={reload} onReconnect={() => connect(a.email)} onError={onError} />
    ))}

    <section className="card">
      <details open={!status.configured}>
        <summary>{status.configured ? `Instellen bij ${p.id === 'google' ? 'Google Cloud' : 'Microsoft Entra'} (al gedaan)` : `Instellen bij ${p.id === 'google' ? 'Google Cloud (eenmalig, ±10 minuten)' : 'Microsoft Entra (eenmalig, ±5 minuten)'}`}</summary>
        {p.guide(status)}
      </details>
    </section>
  </>
}

function AccountCard({ provider: p, account, onChanged, onReconnect, onError }: {
  provider: Provider; account: GoogleAccount; onChanged: () => Promise<void>; onReconnect: () => void; onError: (e: string | null) => void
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
        {account.work && <small className="muted">werk/school</small>}
        {account.loginLost && <span className="error">Login verlopen</span>}
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={state === 'busy'} onClick={() => run(() => p.refresh(account.email))} title="Nieuwe of verwijderde agenda's ophalen">↻ Lijst vernieuwen</button>
        <button className={account.loginLost ? 'btn btn--primary' : 'btn'} disabled={state === 'busy'} onClick={onReconnect} title="Opnieuw inloggen als de toegang verlopen is">Opnieuw inloggen</button>
        <button className="btn btn--danger" disabled={state === 'busy'} onClick={() => run(() => p.disconnect(account.email))}>Ontkoppelen</button>
      </div>

      {cals.length === 0 && <p className="muted">Geen agenda's gevonden in dit account.</p>}
      {cals.map((c) => (
        <div key={c.id} className="row-edit gcal-row">
          <input type="checkbox" className="gcal-row__check" checked={c.enabled} aria-label={`${c.name} tonen`} onChange={(e) => edit(c.id, { enabled: e.target.checked })} />
          <input type="color" value={c.color} aria-label="Kleur" onChange={(e) => edit(c.id, { color: e.target.value })} />
          <input value={c.name} aria-label="Naam op het dashboard" onChange={(e) => edit(c.id, { name: e.target.value })} className={c.enabled ? '' : 'gcal-row--off'} />
          <DisplayPicker value={c.display} onChange={(display) => edit(c.id, { display })} />
        </div>
      ))}

      <div className="btn-row">
        <button className="btn btn--primary" disabled={!dirty || state === 'busy'} onClick={() => run(() => p.save(account.email, cals.map((c) => ({ ...c, display: c.display ?? 'full' }))), true)}>
          {state === 'ok' ? 'Opgeslagen ✓' : 'Opslaan'}
        </button>
        {dirty && <button className="btn" onClick={() => setCals(account.calendars)}>Ongedaan maken</button>}
      </div>
      <small className="muted">Aangevinkte agenda's verschijnen in de agenda-tegel en op de screensaver. Naam, kleur en Weergave gelden alleen voor het dashboard.</small>
    </section>
  )
}

function DisplayPicker({ value, onChange }: { value: CalendarDisplay | undefined; onChange: (d: CalendarDisplay) => void }) {
  return (
    <select value={value ?? 'full'} aria-label="Weergave" title="Weergave" onChange={(e) => onChange(e.target.value as CalendarDisplay)}>
      <option value="full">Weergave: Volledig</option>
      <option value="busy">Weergave: Alleen bezet</option>
    </select>
  )
}

/** iCal links live in the app settings; this section loads and saves them on its own. */
function ICalSection({ onError }: { onError: (e: string | null) => void }) {
  const [s, setS] = useState<AppSettings | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'ok'>('idle')
  const [dirty, setDirty] = useState(false)

  // Load fresh with the PIN header so the private calendar links are included.
  useEffect(() => { api.settings().then(setS).catch((e: Error) => onError(e.message)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null

  const set = (calendars: AppSettings['calendars']) => { setS({ ...s, calendars }); setDirty(true) }
  const edit = (i: number, change: Partial<AppSettings['calendars'][number]>) => set(s.calendars.map((x, j) => (j === i ? { ...x, ...change } : x)))
  const save = async () => {
    setState('busy'); onError(null)
    try {
      // display is always sent: a missing value would reset the link to Volledig.
      const saved = await api.saveSettings({ ...s, calendars: s.calendars.map((c) => ({ ...c, display: c.display ?? 'full' })) })
      setS(saved); setDirty(false)
      await useSettings.getState().load()
      setState('ok'); setTimeout(() => setState('idle'), 2000)
    } catch (e) { onError((e as Error).message); setState('idle') }
  }

  return (
    <section className="card">
      <h2>iCal-links</h2>
      <p className="muted">Voeg een agenda toe met een iCal-link:</p>
      {s.calendars.map((c, i) => (
        <div key={i} className="row-edit">
          <input type="color" value={c.color} aria-label="Kleur" onChange={(e) => edit(i, { color: e.target.value })} />
          <input placeholder="Naam" value={c.name} onChange={(e) => edit(i, { name: e.target.value })} />
          <input className="row-edit__wide" placeholder="https://… .ics" value={c.url} onChange={(e) => edit(i, { url: e.target.value })} />
          <DisplayPicker value={c.display} onChange={(display) => edit(i, { display })} />
          <button className="icon-btn" aria-label="Verwijderen" onClick={() => set(s.calendars.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <div className="btn-row">
        <button className="btn" onClick={() => set([...s.calendars, { name: '', url: '', color: COLORS[s.calendars.length % COLORS.length], display: 'full' }])}>＋ Agenda</button>
        <button className="btn btn--primary" disabled={!dirty || state === 'busy'} onClick={save}>{state === 'ok' ? 'Opgeslagen ✓' : 'Opslaan'}</button>
      </div>
      <small className="muted block">
        Google Agenda: Instellingen → je agenda → <i>Geheim adres in iCal-indeling</i>.
        Outlook: Instellingen → Agenda → Gedeelde agenda's → <i>Een agenda publiceren</i> → kopieer de ICS-link.
        iCloud: deel de agenda openbaar en kopieer de webcal-link.
        De links zijn privé en worden alleen met de editor-pincode getoond.
      </small>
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

function hostOf(uri: string) {
  try { return new URL(uri).hostname } catch { return null }
}

/** Shared by both providers: the fixed redirect URI points at another address than the one this page is opened on. */
function wrongHostWarning(status: Status, providerName: string) {
  const host = hostOf(status.redirectUri)
  if (!host || !status.fixedRedirectUri || host === window.location.hostname) return null
  return <>
    De redirect-URI is vast ingesteld op <code>{host}</code>, maar je opent het dashboard nu via <code>{window.location.hostname}</code>.
    Na het inloggen stuurt {providerName} je naar <code>{host}</code>. Verbind dus vanaf een browser die het dashboard via dat adres opent.
  </>
}

function googleWarning(status: Status) {
  const host = hostOf(status.redirectUri)
  if (!host) return null
  const wrong = wrongHostWarning(status, 'Google')
  if (!wrong && !isUnacceptedHost(host)) return null
  return (
    <div className="notice notice--warn">
      {wrong ?? <>
        Je opent het dashboard via <code>{host}</code>. Google accepteert geen IP-adressen of lokale namen (.local, .lan) als redirect-URI.
        Verbind één keer vanaf de server zelf via <code>http://localhost:8080</code>, of gebruik een echte domeinnaam (bijv. via een reverse proxy).
        Daarna werkt de agenda op elk scherm, ook via het IP-adres.
      </>}
    </div>
  )
}

function microsoftWarning(status: Status) {
  const allowed = (status as MicrosoftStatus).redirectUriAllowed
  const wrong = wrongHostWarning(status, 'Microsoft')
  if (allowed !== false && !wrong) return null
  return (
    <div className="notice notice--warn">
      {wrong ?? <>
        Microsoft accepteert http alleen voor localhost. Stel <code>MICROSOFT_REDIRECT_URI</code> in op een https-adres, of open deze pagina via <code>http://localhost</code> op de server om te verbinden.
      </>}
      {allowed === false && <> Te registreren redirect-URI: <code>{status.redirectUri}</code></>}
    </div>
  )
}

function RedirectUri({ uri }: { uri: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(uri); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* http: no clipboard */ }
  }
  return (
    <div className="row-edit gcal-uri">
      <input readOnly value={uri} onFocus={(e) => e.target.select()} className="row-edit__wide" />
      <button className="btn" onClick={copy}>{copied ? 'Gekopieerd ✓' : 'Kopiëren'}</button>
    </div>
  )
}

function googleGuide(status: Status) {
  return <>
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
        <RedirectUri uri={status.redirectUri} />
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
  </>
}

function microsoftGuide(status: Status) {
  return <>
    <ol className="gcal-steps">
      <li>Ga naar <a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noreferrer">Microsoft Entra → App-registraties</a> en kies <b>Nieuwe registratie</b>.</li>
      <li>
        Kies bij ondersteunde accounttypen <b>Accounts in any organizational directory and personal Microsoft accounts</b>.
        Kies als platform <b>Web</b> en vul als redirect-URI in:
        <RedirectUri uri={status.redirectUri} />
        Microsoft accepteert http alleen voor localhost; gebruik anders een https-adres.
      </li>
      <li>Voeg bij <i>API-machtigingen</i> de gedelegeerde machtiging <code>Calendars.Read</code> toe (Microsoft Graph).</li>
      <li>
        Maak bij <i>Certificaten en geheimen</i> een client secret aan en zet de waarden in <code>.env</code> naast docker-compose.yml. Herstart daarna de container:
        <pre className="code">MICROSOFT_CLIENT_ID=…{'\n'}MICROSOFT_CLIENT_SECRET=…</pre>
      </li>
      <li>Kom terug op deze pagina en klik op <b>Koppelen met Microsoft</b>.</li>
    </ol>
    <small className="muted block">
      Het dashboard vraagt alleen leesrechten op je agenda's. Het vernieuwingstoken blijft op de server en komt nooit in de browser.
    </small>
  </>
}

const GOOGLE: Provider = {
  id: 'google', title: 'Google Agenda', accountKind: 'Google-account', connectLabel: 'Verbinden met Google', mark: <GoogleMark />,
  status: () => api.googleStatus(), connect: (h) => api.googleConnect(h),
  save: (e, c) => api.googleSaveCalendars(e, c), refresh: (e) => api.googleRefresh(e), disconnect: (e) => api.googleDisconnect(e),
  warning: googleWarning, guide: googleGuide,
}

const MICROSOFT: Provider = {
  id: 'microsoft', title: 'Microsoft (Outlook)', accountKind: 'Microsoft-account', connectLabel: 'Koppelen met Microsoft', mark: <MicrosoftMark />,
  status: () => api.microsoftStatus(), connect: (h) => api.microsoftConnect(h),
  save: (e, c) => api.microsoftSaveCalendars(e, c), refresh: (e) => api.microsoftRefresh(e), disconnect: (e) => api.microsoftDisconnect(e),
  warning: microsoftWarning, guide: microsoftGuide,
}

function MicrosoftMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 23 23" aria-hidden="true">
      <path fill="#F25022" d="M1 1h10v10H1z" /><path fill="#7FBA00" d="M12 1h10v10H12z" />
      <path fill="#00A4EF" d="M1 12h10v10H1z" /><path fill="#FFB900" d="M12 12h10v10H12z" />
    </svg>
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
