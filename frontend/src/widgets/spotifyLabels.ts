/** Labels for Spotify device types and item kinds. */
const DEVICE_ICON: Record<string, string> = {
  Speaker: '🔊', Computer: '💻', Smartphone: '📱', Tablet: '📱', TV: '📺', CastVideo: '📺', CastAudio: '🔊', AVR: '📻',
  STB: '📺', AudioDongle: '🔌', GameConsole: '🎮', Automobile: '🚗',
}
export const deviceIcon = (type: string | null | undefined) => DEVICE_ICON[type ?? ''] ?? '🔈'
const KIND_LABEL: Record<string, string> = { playlist: 'Playlist', album: 'Album', artist: 'Artiest', track: 'Nummer', show: 'Podcast', episode: 'Aflevering' }
export const kindLabel = (kind: string) => KIND_LABEL[kind] ?? kind
