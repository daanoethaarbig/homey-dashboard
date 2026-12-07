import type { HouseStatus } from './houseStatus'
import { euro } from './prices'
import { wasteDayLabel, wasteStyle } from './waste'

/** The chips of the Home-balk, one line at the top of the Home. Each opens its full widget. */
export type ChipKind = 'rain' | 'price' | 'waste' | 'unavailable' | 'battery' | 'lights'
export interface Chip { kind: ChipKind; icon: string; text: string }

export interface StripInput {
  /** From rainChip(); null without a location or data. */
  rain: string | null
  price: { now: number; block: { start: string; end: string } | null } | null
  waste: { date: string; type: string }[] | null
  status: HouseStatus
  now: Date
}

/** Only what has something to say, always in the same order. */
export function stripChips({ rain, price, waste, status, now }: StripInput): Chip[] {
  const chips: Chip[] = []
  if (rain) chips.push({ kind: 'rain', icon: rain.startsWith('Regent') ? '🌧' : '🌤', text: rain })
  if (price) {
    const b = price.block
    const end = b ? new Date(b.end).getHours() || 24 : 0
    chips.push({ kind: 'price', icon: '⚡', text: b ? `${euro(price.now)} · goedkoopst ${new Date(b.start).getHours()}–${end}u` : euro(price.now) })
  }
  const soon = wasteSoon(waste ?? [], now)
  if (soon) chips.push({ kind: 'waste', icon: '🗑', text: soon })
  const n = status.unavailable.length, b = status.lowBattery.length, l = status.lightsOn.length
  if (n) chips.push({ kind: 'unavailable', icon: '⚠', text: `${n} onbereikbaar` })
  if (b) chips.push({ kind: 'battery', icon: '🔋', text: `${b} ${b === 1 ? 'batterij' : 'batterijen'} leeg` })
  if (l) chips.push({ kind: 'lights', icon: '💡', text: `${l} ${l === 1 ? 'lamp' : 'lampen'} aan` })
  return chips
}

/** "Vandaag: GFT" / "Morgen: PMD + Papier", or null when nothing is collected today or tomorrow. */
function wasteSoon(pickups: { date: string; type: string }[], now: Date): string | null {
  for (const day of ['Vandaag', 'Morgen']) {
    const types = pickups.filter((p) => wasteDayLabel(p.date, now) === day).map((p) => wasteStyle(p.type).label)
    if (types.length) return `${day}: ${[...new Set(types)].join(' + ')}`
  }
  return null
}

/** The pop-up that stays open: only while its chip is still shown, so it never reopens by itself later. */
export function openPopup(open: ChipKind | null, chips: Chip[]): ChipKind | null {
  return open && chips.some((c) => c.kind === open) ? open : null
}
