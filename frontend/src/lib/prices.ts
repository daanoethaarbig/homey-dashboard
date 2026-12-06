/** One hour of the day-ahead price: `start` ISO (UTC), `price` €/kWh incl. btw and markup. */
export interface PriceHour { start: string; price: number }

const HOUR = 3600_000
const startMs = (h: PriceHour) => new Date(h.start).getTime()

/** The hour that is running now, or null when the data does not cover now. */
export function currentHour(hours: PriceHour[], now: Date): PriceHour | null {
  const t = now.getTime()
  return hours.find((h) => startMs(h) <= t && t < startMs(h) + HOUR) ?? null
}

/**
 * The cheapest `length` consecutive hours that have not ended yet (the running hour counts).
 * With fewer hours left the block is shorter. Null when nothing is left.
 */
export function cheapestBlock(hours: PriceHour[], now: Date, length = 3): { start: string; end: string; avg: number } | null {
  const left = hours.filter((h) => startMs(h) + HOUR > now.getTime()).sort((a, b) => startMs(a) - startMs(b))
  if (!left.length) return null
  const n = Math.min(length, left.length)
  let best: { i: number; avg: number } | null = null
  for (let i = 0; i + n <= left.length; i++) {
    const block = left.slice(i, i + n)
    // Only truly consecutive hours (data can have gaps).
    if (startMs(block[n - 1]) - startMs(block[0]) !== (n - 1) * HOUR) continue
    const avg = block.reduce((s, h) => s + h.price, 0) / n
    if (!best || avg < best.avg) best = { i, avg }
  }
  if (!best) return null
  return { start: left[best.i].start, end: new Date(startMs(left[best.i + n - 1]) + HOUR).toISOString(), avg: best.avg }
}

/** Cheap, normal or expensive compared to the average of `hours` (below 90 % / above 110 %). */
export function priceLevel(price: number, hours: PriceHour[]): 'low' | 'mid' | 'high' {
  if (!hours.length) return 'mid'
  const avg = hours.reduce((s, h) => s + h.price, 0) / hours.length
  const margin = Math.abs(avg) * 0.1
  return price < avg - margin ? 'low' : price > avg + margin ? 'high' : 'mid'
}

export const euro = (v: number) => `€${v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
