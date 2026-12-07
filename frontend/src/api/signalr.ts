import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import type { CapabilityChange, SpotifyPlayer } from './types'
import { api } from './rest'
import { useDevices } from '../store/devices'
import { usePopup } from '../store/popup'
import { useSettings } from '../store/settings'
import { useSpotify } from '../store/spotify'

/**
 * One SignalR connection for the whole app. After every (re)connect we load the full state snapshot,
 * so updates missed while offline (tablet asleep, Wi-Fi drop, backend restart) are never lost.
 */
const connection = new HubConnectionBuilder()
  .withUrl('/hubs/homey')
  .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (ctx) => Math.min(30_000, 1000 * 2 ** ctx.previousRetryCount) })
  .configureLogging(LogLevel.Warning)
  .build()

connection.on('CapabilitiesChanged', (changes: CapabilityChange[]) => useDevices.getState().applyChanges(changes))
connection.on('HomeyStatus', (online: boolean) => useDevices.getState().setHomeyOnline(online))
connection.on('SettingsChanged', () => { void useSettings.getState().load(); void useSpotify.getState().load() })
connection.on('SpotifyState', (p: SpotifyPlayer) => useSpotify.getState().setPlayer(p))
// POST /api/display/popup (e.g. from a Homey flow): only wall screens show it.
connection.on('ShowCamera', (p: { stream: string; seconds: number; title?: string | null }) => {
  if (useSettings.getState().kiosk) usePopup.getState().show({ stream: p.stream, seconds: p.seconds, title: p.title ?? undefined, sound: true })
})

async function loadSnapshot() {
  void useSpotify.getState().load()
  try {
    const s = await api.state()
    useDevices.getState().replaceAll(s.devices, s.online)
  } catch { /* backend unreachable; the status bar shows it */ }
}

connection.onreconnecting(() => useDevices.getState().setLive(false))
connection.onreconnected(async () => {
  useDevices.getState().setLive(true)
  await Promise.all([loadSnapshot(), useSettings.getState().load()])
})
connection.onclose(() => {
  useDevices.getState().setLive(false)
  setTimeout(startLive, 5000) // automatic reconnect gave up: keep trying
})

let starting: Promise<void> | null = null
export function startLive(): Promise<void> {
  if (connection.state !== HubConnectionState.Disconnected) return Promise.resolve()
  starting ??= connection.start()
    .then(async () => {
      useDevices.getState().setLive(true)
      await Promise.all([loadSnapshot(), useSettings.getState().load()])
    })
    .catch(() => { setTimeout(startLive, 5000) })
    .finally(() => { starting = null })
  return starting
}

// A tablet that wakes up from sleep: refresh immediately instead of waiting for the reconnect timer.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (connection.state === HubConnectionState.Connected) void loadSnapshot()
    else void startLive()
  }
})
