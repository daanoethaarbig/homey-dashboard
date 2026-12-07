import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/rest'
import type { SpotifyDevice, SpotifyStatus } from '../api/types'
import { PinGate } from '../components/PinGate'
import { useSpotify } from '../store/spotify'
import { deviceIcon } from '../widgets/spotifyLabels'

/** Connect a Spotify account with OAuth. The refresh token stays on the server. */
export function SpotifyPage() {
  return <PinGate cancelTo="/instellingen"><SpotifySettings /></PinGate>
}

function SpotifySettings() {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<SpotifyStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Result of the Spotify redirect (only when it reached this server), kept after the query string is cleaned up.
  const [notice, setNotice] = useState(() => ({ connected: params.get('connected'), error: params.get('error') }))
  // Waiting for the user to paste the 127.0.0.1 address from the other device.
  const [awaitingPaste, setAwaitingPaste] = useState(false)

  const reload = () => api.spotifyStatus().then(setStatus).catch((e: Error) => setError(e.message))
  useEffect(() => {
    void reload()
    if (params.has('connected') || params.has('error')) setParams({}, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    setBusy(true); setError(null)
    // Spotify will send this browser to 127.0.0.1, which is not this server: log in in a new tab and paste the address back.
    // Open the tab now, during the click, or the popup blocker stops it.
    const tab = redirectReachesThisServer(status!.redirectUri) ? null : window.open('about:blank', '_blank')
    try {
      const { url } = await api.spotifyConnect()
      if (!tab) { window.location.href = url; return }
      tab.location.href = url
      setAwaitingPaste(true)
    } catch (e) { tab?.close(); setError((e as Error).message) } finally { setBusy(false) }
  }

  const finished = async (name: string) => {
    setAwaitingPaste(false)
    setNotice({ connected: name, error: null })
    await reload()
    await useSpotify.getState().load()
  }

  const disconnect = async () => {
    if (!confirm('Spotify ontkoppelen? Tegels in Spotify-modus werken dan niet meer tot je opnieuw koppelt.')) return
    setBusy(true); setError(null)
    try { await api.spotifyDisconnect(); setNotice({ connected: null, error: null }); await reload(); await useSpotify.getState().load() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="settings-page">
      <header className="topbar">
        <Link className="icon-btn" to="/instellingen" aria-label="Terug">←</Link>
        <span className="topbar__dash topbar__dash--single">Spotify</span>
        <span style={{ flex: 1 }} />
        {error && <span className="error">{error}</span>}
      </header>

      <main className="settings">
        {notice.connected && <div className="notice notice--ok">✓ Verbonden als {notice.connected}. Zet een Speaker-tegel op <b>Bron: Spotify</b> om te beginnen.</div>}
        {notice.error && <div className="notice notice--error">Verbinden mislukt: {notice.error}</div>}

        {!status ? <div className="center muted">{error ?? 'Laden…'}</div> : <>
          <section className="card">
            <h2>Verbinding</h2>
            {!status.configured ? (
              <p>Nog niet ingesteld: de server heeft een eigen Spotify-app nodig. Volg de stappen hieronder; daarna kun je hier inloggen.</p>
            ) : status.account ? <>
              <p>Verbonden als <b>{status.account.displayName}</b>{status.account.product && status.account.product !== 'premium' && <> (abonnement: {status.account.product})</>}.</p>
              {status.account.product && status.account.product !== 'premium' && (
                <div className="notice notice--warn">Dit account heeft geen Premium. Je ziet wat er speelt, maar afspelen en bedienen weigert Spotify.</div>
              )}
            </> : (
              <p>Klaar om te verbinden. Log in met je Spotify-account (Premium nodig om af te spelen).</p>
            )}

            {awaitingPaste ? (
              <PasteBox redirectUri={status.redirectUri} onDone={finished} onCancel={() => setAwaitingPaste(false)} />
            ) : (
              <div className="btn-row">
                <button className="btn btn--primary" disabled={!status.configured || busy} onClick={connect}>
                  <SpotifyMark /> {status.account ? 'Opnieuw verbinden' : 'Verbinden met Spotify'}
                </button>
                {status.account && <button className="btn btn--danger" disabled={busy} onClick={disconnect}>Ontkoppelen</button>}
                {status.configured && !redirectReachesThisServer(status.redirectUri) && (
                  <button className="btn" onClick={() => setAwaitingPaste(true)}>Ik heb al een adres om te plakken</button>
                )}
              </div>
            )}
          </section>

          {status.account && <DevicesCard />}

          <SetupGuide status={status} />
        </>}
      </main>
    </div>
  )
}

/** True when Spotify's redirect lands on the server this browser talks to (https domain, or this browser runs on the server). */
function redirectReachesThisServer(redirectUri: string) {
  try {
    const u = new URL(redirectUri)
    const here = window.location
    const loopback = (h: string) => h === '127.0.0.1' || h === 'localhost' || h === '[::1]'
    if (loopback(u.hostname)) return loopback(here.hostname) && (u.port || '80') === (here.port || '80')
    return u.host === here.host
  } catch { return false }
}

function PasteBox({ redirectUri, onDone, onCancel }: { redirectUri: string; onDone: (name: string) => Promise<void>; onCancel: () => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true); setError(null)
    try { await onDone((await api.spotifyComplete(url)).displayName) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="notice">
      <ol className="gcal-steps">
        <li>Log in bij Spotify in het tabblad dat net openging en klik op <b>Akkoord</b>.</li>
        <li>Daarna probeert de browser <code>{new URL(redirectUri).host}</code> te openen en meldt dat de pagina niet bereikbaar is. <b>Dat klopt.</b></li>
        <li>Kopieer het volledige adres uit de adresbalk van dat tabblad (het begint met <code>{redirectUri}?code=</code>) en plak het hieronder.</li>
      </ol>
      <div className="row-edit">
        <input className="row-edit__wide" placeholder={`${redirectUri}?code=…&state=…`} value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
        <button className="btn btn--primary" disabled={!url.trim() || busy} onClick={submit}>{busy ? 'Bezig…' : 'Koppelen'}</button>
        <button className="btn" onClick={onCancel}>Annuleren</button>
      </div>
      {error && <p className="error">{error}</p>}
      <small className="muted block">De code is 15 minuten geldig en werkt één keer. Lukt het niet, klik dan opnieuw op Verbinden.</small>
    </div>
  )
}

function DevicesCard() {
  const [devices, setDevices] = useState<SpotifyDevice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fetchDevices = () => api.spotifyDevices().then((d) => { setDevices(d); setError(null) }).catch((e: Error) => setError(e.message))
  const load = () => { setDevices(null); setError(null); void fetchDevices() }
  useEffect(() => { void fetchDevices() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card">
      <div className="gcal-head">
        <h2>Test: speakers die Spotify nu ziet</h2>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={load}>↻ Opnieuw</button>
      </div>
      {error && <p className="error">{error}</p>}
      {!devices && !error && <p className="muted">Laden…</p>}
      {devices?.length === 0 && <p className="muted">Geen speakers gevonden.</p>}
      {devices && devices.length > 0 && (
        <ul className="gcal-preview">
          {devices.map((d) => (
            <li key={d.id}>
              <span>{deviceIcon(d.type)}</span>
              <span>{d.name}</span>
              <small className="muted"> · {d.type}{d.active ? ' · speelt nu' : ''}{d.restricted ? ' · niet te bedienen' : ''}</small>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">
        Spotify toont alleen Spotify Connect-speakers die kort geleden actief waren. Mist er een? Open de Spotify-app op je telefoon,
        kies die speaker één keer via het speaker-icoon, en klik op Opnieuw. Chromecast- en Google-speakers verschijnen soms pas nadat je er vanuit de app naar hebt gecast.
      </small>
    </section>
  )
}

function SetupGuide({ status }: { status: SpotifyStatus }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(status.redirectUri); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* http: no clipboard */ }
  }
  return (
    <section className="card">
      <details open={!status.configured}>
        <summary>{status.configured ? 'Instellen op developer.spotify.com (al gedaan)' : 'Instellen op developer.spotify.com (eenmalig, ±5 minuten)'}</summary>
        <ol className="gcal-steps">
          <li>Ga naar <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a>, log in met je Spotify-account en klik op <b>Create app</b>.</li>
          <li>
            Vul een naam in (bijv. <i>Homey Dashboard</i>), een korte beschrijving, en als <i>Redirect URI</i> precies:
            <div className="row-edit gcal-uri">
              <input readOnly value={status.redirectUri} onFocus={(e) => e.target.select()} className="row-edit__wide" />
              <button className="btn" onClick={copy}>{copied ? 'Gekopieerd ✓' : 'Kopiëren'}</button>
            </div>
            Klik op <b>Add</b> naast het veld. Spotify accepteert alleen <code>https://</code> of <code>http://127.0.0.1</code> met poortnummer, daarom staat hier niet het IP-adres van je server.
          </li>
          <li>Vink bij <i>Which API/SDKs are you planning to use?</i> <b>Web API</b> aan, ga akkoord met de voorwaarden en klik op <b>Save</b>.</li>
          <li>
            Je app staat in <i>Development mode</i>. Alleen jijzelf kunt dan inloggen. Andere gezinsleden voeg je toe onder <i>Settings → User Management</i> (naam + e-mailadres van hun Spotify-account).
          </li>
          <li>
            Open <i>Settings</i> van je app en kopieer de <b>Client ID</b> en (via <i>View client secret</i>) het <b>Client secret</b> naar <code>.env</code> naast docker-compose.yml.
            Herstart daarna de container (<code>docker compose up -d</code>):
            <pre className="code">SPOTIFY_CLIENT_ID=…{'\n'}SPOTIFY_CLIENT_SECRET=…</pre>
          </li>
          <li>
            Kom terug op deze pagina en klik op <b>Verbinden met Spotify</b>.
            Doe je dat op de computer waar de server draait (via <code>http://127.0.0.1</code>), dan kom je vanzelf hier terug.
            Doe je het op een tablet of andere pc, dan plak je na het inloggen één keer het adres uit de adresbalk; de pagina legt het uit.
          </li>
        </ol>
        <small className="muted block">
          Het vernieuwingstoken blijft op de server (<code>data/spotify.json</code>) en komt nooit in de browser.
          Ontkoppelen verwijdert het van de server; de toegang helemaal intrekken doe je bij <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">spotify.com/account/apps</a>.
          {status.fixedRedirectUri && <> De redirect-URI komt uit <code>SPOTIFY_REDIRECT_URI</code>.</>}
        </small>
      </details>
    </section>
  )
}

function SpotifyMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1ED760" />
      <path d="M17.4 16.6a.75.75 0 0 1-1 .25c-2.85-1.74-6.43-2.13-10.65-1.17a.75.75 0 1 1-.33-1.46c4.62-1.06 8.58-.6 11.73 1.33.35.21.46.68.25 1.05zm1.47-3.27a.94.94 0 0 1-1.29.31c-3.26-2-8.23-2.59-12.09-1.42a.94.94 0 1 1-.54-1.8c4.41-1.34 9.89-.69 13.6 1.6.44.27.58.85.32 1.31zm.13-3.4C15.09 7.6 8.63 7.38 4.9 8.52a1.13 1.13 0 1 1-.66-2.16c4.28-1.3 11.4-1.05 15.9 1.62a1.13 1.13 0 0 1-1.14 1.95z" fill="#000" />
    </svg>
  )
}
