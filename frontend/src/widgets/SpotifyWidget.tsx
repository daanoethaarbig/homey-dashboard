import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/rest'
import type { SpotifyDevice, SpotifyItem, SpotifySearch } from '../api/types'
import { currentProgress, useSpotify } from '../store/spotify'
import { Tile, useAction, type WidgetProps } from './common'
import { deviceIcon, kindLabel } from './spotifyLabels'
import { useLiveSlider } from './useLiveSlider'

/** The speaker to play on: the widget's choice when Spotify still sees it, else whatever plays now. */
function pickDevice(devices: SpotifyDevice[] | null, preferred: string | undefined, activeId: string | null | undefined) {
  if (preferred && (!devices || devices.some((d) => d.id === preferred))) return preferred
  return activeId ?? devices?.find((d) => d.active)?.id ?? devices?.[0]?.id ?? null
}

// ---------------------------------------------------------------- tile

export function SpotifyMediaWidget({ widget, editing }: WidgetProps) {
  const { icon, spotifyDeviceId, spotifyFavorites } = widget.config
  const connected = useSpotify((s) => s.connected)
  const player = useSpotify((s) => s.player)
  const patch = useSpotify((s) => s.patchPlayer)
  const { status, error, run } = useAction()
  const [open, setOpen] = useState(false)
  // Spotify limits requests, so volume steps go out a bit less often than for Homey devices.
  const volume = useLiveSlider((v) => { patch({ volume: v }); return run(() => api.spotifyVolume(v, useSpotify.getState().player?.deviceId)) }, 400)
  const title = widget.title || 'Spotify'

  if (connected === false) {
    return <Tile icon={icon ?? '🎧'} title={title} value="Niet verbonden" subtitle="Koppel Spotify bij Instellingen → Spotify" />
  }

  const active = !!player?.active
  const playing = active && player!.isPlaying
  const vol = volume.draft ?? player?.volume ?? 0
  const toggle = () => run(async () => {
    if (playing) { patch({ isPlaying: false }); await api.spotifyPause() }
    else if (active) { patch({ isPlaying: true }); await api.spotifyPlay({ deviceId: player!.deviceId }) }
    else setOpen(true) // nothing to resume: choose something
  })
  const showVolume = active && player!.supportsVolume && player!.volume !== null && widget.h >= 3

  return (
    <Tile icon={icon ?? '🎧'} title={title} status={status} active={playing} className="spotify"
      subtitle={error ?? (active ? <>{deviceIcon(player!.deviceType)} {player!.deviceName}</> : undefined)}>
      <div className="spotify__now">
        {player?.imageUrl && active && widget.h >= 2 && <img className="spotify__art" src={player.imageUrl} alt="" />}
        <div className="media__now">
          <b>{active ? player!.title ?? 'Speelt af' : 'Niets aan het afspelen'}</b>
          {active && player!.artist && <span>{player!.artist}</span>}
          {!active && <span>Kies iets om af te spelen</span>}
        </div>
      </div>
      {active && player!.durationMs > 0 && <Progress />}
      <div className="media__buttons">
        <button disabled={editing || !active} onClick={() => run(() => api.spotifyPrevious())} aria-label="Vorige">⏮</button>
        <button className="media__play" disabled={editing} onClick={toggle} aria-label={playing ? 'Pauze' : 'Afspelen'}>{playing ? '⏸' : '▶'}</button>
        <button disabled={editing || !active} onClick={() => run(() => api.spotifyNext())} aria-label="Volgende">⏭</button>
        <button disabled={editing} onClick={() => setOpen(true)} aria-label="Muziek en speaker kiezen" title="Muziek en speaker kiezen">☰</button>
      </div>
      {showVolume && (
        <input className="slider" type="range" min={0} max={100} step={1} value={vol} disabled={editing} aria-label="Volume"
          {...volume.handlers} />
      )}
      {open && <SpotifySheet preferredDevice={spotifyDeviceId} favorites={spotifyFavorites ?? []} onClose={() => setOpen(false)} />}
    </Tile>
  )
}

/** Thin progress bar that counts on by itself between polls. */
function Progress() {
  const player = useSpotify((s) => s.player)
  const receivedAt = useSpotify((s) => s.receivedAt)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!player?.isPlaying) return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [player?.isPlaying])
  if (!player) return null
  const pct = Math.min(100, (currentProgress(player, receivedAt) / player.durationMs) * 100)
  return <div className="spotify__progress"><span style={{ width: `${pct}%` }} /></div>
}

// ---------------------------------------------------------------- chooser (speaker + music)

function SpotifySheet({ preferredDevice, favorites, onClose }: { preferredDevice?: string; favorites: SpotifyItem[]; onClose: () => void }) {
  const devices = useSpotify((s) => s.devices)
  const loadDevices = useSpotify((s) => s.loadDevices)
  const player = useSpotify((s) => s.player)
  const [deviceId, setDeviceId] = useState<string | null>(() => pickDevice(devices, preferredDevice, player?.deviceId))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const refreshDevices = () => loadDevices()
    .then((ds) => setDeviceId((cur) => (cur && ds.some((d) => d.id === cur) ? cur : pickDevice(ds, preferredDevice, player?.deviceId))))
    .catch((e: Error) => setError(e.message))
  useEffect(() => { void refreshDevices() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const play = async (item: SpotifyItem) => {
    setBusy(item.uri); setError(null)
    try {
      const isTrack = item.kind === 'track' || item.kind === 'episode'
      await api.spotifyPlay({ deviceId, contextUri: isTrack ? undefined : item.uri, trackUri: isTrack ? item.uri : undefined })
      onClose()
    } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }
  const moveHere = async () => {
    if (!deviceId) return
    setBusy('transfer'); setError(null)
    try { await api.spotifyTransfer(deviceId, true); onClose() } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }
  const canMove = player?.active && deviceId && deviceId !== player.deviceId

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal spotify-sheet" role="dialog" aria-label="Spotify" onClick={(e) => e.stopPropagation()}>
        <div className="spotify-sheet__head">
          <h2>🎧 Spotify</h2>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten">✕</button>
        </div>

        <div className="spotify-sheet__devices">
          <select value={deviceId ?? ''} onChange={(e) => setDeviceId(e.target.value || null)} aria-label="Speaker">
            {!devices && <option value="">Speakers zoeken…</option>}
            {devices?.length === 0 && <option value="">Geen speakers gevonden</option>}
            {devices?.map((d) => (
              <option key={d.id} value={d.id} disabled={d.restricted}>
                {deviceIcon(d.type)} {d.name}{d.active ? ' (speelt nu)' : ''}{d.restricted ? ' (niet te bedienen)' : ''}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => void refreshDevices()} title="Speakers opnieuw zoeken">↻</button>
          {canMove && <button className="btn" disabled={busy !== null} onClick={moveHere}>Muziek hierheen</button>}
        </div>
        {devices?.length === 0 && (
          <p className="muted spotify-sheet__hint">Spotify ziet alleen speakers die kort geleden actief waren. Open Spotify op je telefoon, kies de speaker één keer via Spotify Connect, en tik op ↻.</p>
        )}
        {error && <p className="error">{error}</p>}

        <SpotifyBrowser favorites={favorites} busyUri={busy} onPick={play} />
      </div>
    </div>,
    document.body,
  )
}

// ---------------------------------------------------------------- browsing: favourites, playlists, search

type Tab = 'favorites' | 'playlists' | 'search'

/** Tabs with favourites (optional), your playlists and search. Used in the tile's chooser and in the widget editor. */
export function SpotifyBrowser({ favorites, onPick, busyUri, pickLabel, isPicked }: {
  favorites?: SpotifyItem[]
  onPick: (item: SpotifyItem) => void
  busyUri?: string | null
  /** Editor: text on the button ("＋"), instead of tapping the whole row. */
  pickLabel?: string
  isPicked?: (item: SpotifyItem) => boolean
}) {
  const hasFavorites = !!favorites?.length
  const [tab, setTab] = useState<Tab>(hasFavorites ? 'favorites' : 'playlists')

  return (
    <div className="spotify-browser">
      <div className="spotify-browser__tabs" role="tablist">
        {hasFavorites && <TabButton tab="favorites" current={tab} onClick={setTab}>★ Favorieten</TabButton>}
        <TabButton tab="playlists" current={tab} onClick={setTab}>Playlists</TabButton>
        <TabButton tab="search" current={tab} onClick={setTab}>🔍 Zoeken</TabButton>
      </div>
      <div className="spotify-browser__body">
        {tab === 'favorites' && <ItemList items={favorites ?? []} onPick={onPick} busyUri={busyUri} pickLabel={pickLabel} isPicked={isPicked} />}
        {tab === 'playlists' && <Playlists onPick={onPick} busyUri={busyUri} pickLabel={pickLabel} isPicked={isPicked} />}
        {tab === 'search' && <Search onPick={onPick} busyUri={busyUri} pickLabel={pickLabel} isPicked={isPicked} />}
      </div>
    </div>
  )
}

function TabButton({ tab, current, onClick, children }: { tab: Tab; current: Tab; onClick: (t: Tab) => void; children: ReactNode }) {
  return <button role="tab" aria-selected={tab === current} className={`chip ${tab === current ? 'chip--on' : ''}`} onClick={() => onClick(tab)}>{children}</button>
}

type ListProps = { onPick: (item: SpotifyItem) => void; busyUri?: string | null; pickLabel?: string; isPicked?: (item: SpotifyItem) => boolean }

function Playlists(p: ListProps) {
  const playlists = useSpotify((s) => s.playlists)
  const load = useSpotify((s) => s.loadPlaylists)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])
  if (error) return <p className="error">{error}</p>
  if (!playlists) return <p className="muted">Laden…</p>
  if (playlists.length === 0) return <p className="muted">Geen playlists gevonden.</p>
  return <ItemList items={playlists} {...p} />
}

function Search(p: ListProps) {
  const [q, setQ] = useState('')
  const [result, setResult] = useState<SpotifySearch | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  // Search while typing, after a short pause.
  useEffect(() => {
    const query = q.trim()
    if (query.length < 2) return
    const n = ++seq.current
    const t = setTimeout(() => {
      setLoading(true)
      api.spotifySearch(query)
        .then((r) => { if (n === seq.current) { setResult(r); setError(null) } })
        .catch((e: Error) => { if (n === seq.current) setError(e.message) })
        .finally(() => { if (n === seq.current) setLoading(false) })
    }, 400)
    return () => clearTimeout(t)
  }, [q])

  const shown = q.trim().length >= 2 ? result : null
  const sections: [string, SpotifyItem[]][] = shown
    ? [['Artiesten', shown.artists], ['Nummers', shown.tracks], ['Albums', shown.albums], ['Playlists', shown.playlists]]
    : []
  return <>
    <input className="spotify-browser__search" type="search" placeholder="Artiest, nummer, album of playlist" value={q}
      onChange={(e) => setQ(e.target.value)} autoFocus enterKeyHint="search" />
    {error && <p className="error">{error}</p>}
    {loading && !shown && <p className="muted">Zoeken…</p>}
    {shown && sections.every(([, items]) => items.length === 0) && <p className="muted">Niets gevonden.</p>}
    {sections.filter(([, items]) => items.length > 0).map(([label, items]) => (
      <div key={label}>
        <h3 className="spotify-browser__section">{label}</h3>
        <ItemList items={items.slice(0, 5)} {...p} />
      </div>
    ))}
  </>
}

function ItemList({ items, onPick, busyUri, pickLabel, isPicked }: ListProps & { items: SpotifyItem[] }) {
  return (
    <ul className="spotify-list">
      {items.map((it) => {
        const picked = isPicked?.(it) ?? false
        const content = <>
          {it.imageUrl ? <img src={it.imageUrl} alt="" loading="lazy" className={it.kind === 'artist' ? 'round' : ''} /> : <span className="spotify-list__noart">♪</span>}
          <span className="spotify-list__text">
            <b>{it.name}</b>
            <small>{kindLabel(it.kind)}{it.subtitle ? ` · ${it.subtitle}` : ''}</small>
          </span>
        </>
        return (
          <li key={it.uri}>
            {pickLabel ? (
              <div className="spotify-list__row">
                {content}
                <button className="btn" disabled={picked} onClick={() => onPick(it)}>{picked ? '✓' : pickLabel}</button>
              </div>
            ) : (
              <button className="spotify-list__row" disabled={!!busyUri} onClick={() => onPick(it)}>
                {content}
                <span className="spotify-list__go">{busyUri === it.uri ? '…' : '▶'}</span>
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
