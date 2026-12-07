import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { SpotifyItem } from '../api/types'
import { useSpotify } from '../store/spotify'
import type { EditorProps } from './editors'
import { SpotifyBrowser } from './SpotifyWidget'
import { deviceIcon, kindLabel } from './spotifyLabels'

/** Media widget in Spotify mode: preferred speaker and pinned favourites. */
export function SpotifyMediaEditor({ config, onChange }: EditorProps) {
  const connected = useSpotify((s) => s.connected)
  const devices = useSpotify((s) => s.devices)
  const loadDevices = useSpotify((s) => s.loadDevices)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (connected) loadDevices().catch((e: Error) => setError(e.message)) }, [connected, loadDevices])

  if (connected === false) {
    return <p className="error">Spotify is nog niet gekoppeld. Doe dat eerst bij <Link to="/instellingen/spotify">Instellingen → Spotify</Link>.</p>
  }

  const favorites = config.spotifyFavorites ?? []
  const setFavorites = (list: SpotifyItem[]) => onChange({ ...config, spotifyFavorites: list })
  const move = (i: number, d: -1 | 1) => {
    const list = [...favorites]
    ;[list[i], list[i + d]] = [list[i + d], list[i]]
    setFavorites(list)
  }
  const unknownDevice = config.spotifyDeviceId && devices && !devices.some((d) => d.id === config.spotifyDeviceId)

  return <>
    <label className="field">
      <span>Standaard-speaker {error && <em className="error">({error})</em>}</span>
      <select value={config.spotifyDeviceId ?? ''} onChange={(e) => onChange({ ...config, spotifyDeviceId: e.target.value || undefined })}>
        <option value="">De speaker die nu speelt</option>
        {devices?.map((d) => <option key={d.id} value={d.id}>{deviceIcon(d.type)} {d.name}</option>)}
        {unknownDevice && <option value={config.spotifyDeviceId}>(speaker nu niet zichtbaar)</option>}
      </select>
      <small>Je kunt bij het afspelen altijd een andere speaker kiezen. Staat een speaker er niet bij? Speel er één keer iets op af via de Spotify-app.</small>
    </label>

    <div className="field">
      <span>Favorieten ({favorites.length})</span>
      {favorites.length === 0 && <small>Nog geen favorieten. Voeg hieronder playlists, albums, artiesten of nummers toe; ze staan bovenaan in de tegel.</small>}
      <ul className="spotify-list spotify-list--edit">
        {favorites.map((f, i) => (
          <li key={f.uri}>
            <div className="spotify-list__row">
              {f.imageUrl ? <img src={f.imageUrl} alt="" className={f.kind === 'artist' ? 'round' : ''} /> : <span className="spotify-list__noart">♪</span>}
              <span className="spotify-list__text"><b>{f.name}</b><small>{kindLabel(f.kind)}{f.subtitle ? ` · ${f.subtitle}` : ''}</small></span>
              <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Omhoog">↑</button>
              <button className="icon-btn" disabled={i === favorites.length - 1} onClick={() => move(i, 1)} aria-label="Omlaag">↓</button>
              <button className="icon-btn" onClick={() => setFavorites(favorites.filter((x) => x.uri !== f.uri))} aria-label="Verwijderen">✕</button>
            </div>
          </li>
        ))}
      </ul>
    </div>

    {connected && (
      <div className="field">
        <span>Favoriet toevoegen</span>
        <SpotifyBrowser pickLabel="＋" isPicked={(it) => favorites.some((f) => f.uri === it.uri)}
          onPick={(it) => setFavorites([...favorites, it])} />
      </div>
    )}
  </>
}
