import { create } from 'zustand'
import { api } from '../api/rest'
import type { SpotifyDevice, SpotifyItem, SpotifyPlayer } from '../api/types'

interface SpotifyState {
  /** Spotify account connected on the server. null = not known yet. */
  connected: boolean | null
  player: SpotifyPlayer | null
  /** Browser clock when `player` arrived, so the progress bar counts on without trusting the server clock. */
  receivedAt: number
  devices: SpotifyDevice[] | null
  playlists: SpotifyItem[] | null
  load: () => Promise<void>
  setPlayer: (p: SpotifyPlayer) => void
  /** Optimistic change while a command is on its way; the next poll sets the truth. */
  patchPlayer: (p: Partial<SpotifyPlayer>) => void
  loadDevices: () => Promise<SpotifyDevice[]>
  loadPlaylists: (fresh?: boolean) => Promise<void>
}

export const useSpotify = create<SpotifyState>((set, get) => ({
  connected: null,
  player: null,
  receivedAt: 0,
  devices: null,
  playlists: null,
  load: async () => {
    try {
      const { connected } = await api.spotifyConnected()
      set({ connected })
      if (connected) get().setPlayer(await api.spotifyPlayer())
      else set({ player: null, devices: null, playlists: null })
    } catch { /* keep previous */ }
  },
  setPlayer: (player) => set({ player, receivedAt: Date.now() }),
  patchPlayer: (p) => {
    const cur = get().player
    if (!cur) return
    // Freeze progress at "now" when pausing, so the bar stops where it is.
    const progressMs = p.isPlaying === false && cur.isPlaying ? currentProgress(cur, get().receivedAt) : cur.progressMs
    set({ player: { ...cur, progressMs, ...p }, receivedAt: Date.now() })
  },
  loadDevices: async () => {
    const devices = await api.spotifyDevices()
    set({ devices })
    return devices
  },
  loadPlaylists: async (fresh) => {
    if (get().playlists && !fresh) return
    set({ playlists: await api.spotifyPlaylists() })
  },
}))

export function currentProgress(p: SpotifyPlayer, receivedAt: number, now = Date.now()) {
  const ms = p.progressMs + (p.isPlaying ? now - receivedAt : 0)
  return p.durationMs ? Math.min(ms, p.durationMs) : ms
}
