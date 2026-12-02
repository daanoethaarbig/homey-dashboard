/** WMO weather codes as used by Open-Meteo → icon + Dutch description. */
const CODES: Record<number, [string, string, string?]> = {
  // code: [day icon, label, night icon]
  0: ['☀️', 'Helder', '🌙'],
  1: ['🌤️', 'Overwegend helder', '🌙'],
  2: ['⛅', 'Half bewolkt', '☁️'],
  3: ['☁️', 'Bewolkt'],
  45: ['🌫️', 'Mist'], 48: ['🌫️', 'Rijpmist'],
  51: ['🌦️', 'Lichte motregen'], 53: ['🌦️', 'Motregen'], 55: ['🌧️', 'Zware motregen'],
  56: ['🌧️', 'IJzel'], 57: ['🌧️', 'Zware ijzel'],
  61: ['🌦️', 'Lichte regen'], 63: ['🌧️', 'Regen'], 65: ['🌧️', 'Zware regen'],
  66: ['🌧️', 'IJzelregen'], 67: ['🌧️', 'Zware ijzelregen'],
  71: ['🌨️', 'Lichte sneeuw'], 73: ['🌨️', 'Sneeuw'], 75: ['❄️', 'Zware sneeuw'], 77: ['🌨️', 'Korrelsneeuw'],
  80: ['🌦️', 'Lichte buien'], 81: ['🌧️', 'Buien'], 82: ['⛈️', 'Zware buien'],
  85: ['🌨️', 'Sneeuwbuien'], 86: ['❄️', 'Zware sneeuwbuien'],
  95: ['⛈️', 'Onweer'], 96: ['⛈️', 'Onweer met hagel'], 99: ['⛈️', 'Zwaar onweer met hagel'],
}

export function weatherIcon(code: number, isDay = true) {
  const c = CODES[code]
  if (!c) return '🌡️'
  return !isDay && c[2] ? c[2] : c[0]
}

export function weatherLabel(code: number) {
  return CODES[code]?.[1] ?? 'Onbekend'
}

export const dayName = (isoDate: string, i: number) =>
  i === 0 ? 'Vandaag' : i === 1 ? 'Morgen'
    : new Date(isoDate + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short' })
