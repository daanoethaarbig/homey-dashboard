/** Buienradar's 2-hour forecast: one point per 5 minutes, time "HH:mm" (Dutch local time). */
export interface RainPoint { time: string; mmPerHour: number }

const WET = 0.1 // mm/h; below this Buienradar's lowest values are drizzle we call dry

export function rainIntensity(mm: number): 'licht' | 'matig' | 'zwaar' {
  return mm < 2.5 ? 'licht' : mm < 10 ? 'matig' : 'zwaar'
}

/** Minutes from `now` to "HH:mm", in −720…720 (so 00:10 is just after 23:55). */
function minutesFrom(now: Date, hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  const diff = h * 60 + m - (now.getHours() * 60 + now.getMinutes())
  return ((diff + 720 + 1440) % 1440) - 720
}

/** The points from the current 5-minute slot on. */
function upcoming(points: RainPoint[], now: Date) {
  return points.filter((p) => minutesFrom(now, p.time) > -5)
}

/** Sentence for the Buienradar widget, or null without data. */
export function rainSummary(points: RainPoint[], now: Date): string | null {
  const pts = upcoming(points, now)
  if (!pts.length) return null
  const wet = (p: RainPoint) => p.mmPerHour >= WET
  if (wet(pts[0])) {
    const dry = pts.find((p) => !wet(p))
    return dry ? `Regent nu, droog om ${dry.time}` : 'Regent nu, de komende 2 uur'
  }
  const first = pts.find(wet)
  if (!first) return 'Komende 2 uur droog'
  const peak = Math.max(...pts.slice(pts.indexOf(first)).map((p) => p.mmPerHour))
  return `Regen vanaf ${first.time} (${rainIntensity(peak)})`
}

/** Short text for the Home-balk, or null without data. */
export function rainChip(points: RainPoint[], now: Date): string | null {
  const pts = upcoming(points, now)
  if (!pts.length) return null
  if (pts[0].mmPerHour >= WET) return 'Regent nu'
  const first = pts.find((p) => p.mmPerHour >= WET)
  return first ? `Droog tot ${first.time}` : 'Droog'
}
