import { describe, expect, it } from 'vitest'
import { cheapestBlock, currentHour, priceLevel, type PriceHour } from './prices'

/** Hours of 5 Dec 2026 (local time) from `startHour`, prices by index. */
const day = (prices: number[], startHour = 0): PriceHour[] =>
  prices.map((price, i) => ({ start: new Date(2026, 11, 5, startHour + i).toISOString(), price }))
const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m)
const hourOf = (iso: string) => new Date(iso).getHours()

describe('cheapestBlock', () => {
  const prices: number[] = Array.from({ length: 24 }, (_, h) => (h >= 13 && h < 16 ? 0.08 : 0.3))

  it('finds the 3 cheapest consecutive hours from now', () => {
    const b = cheapestBlock(day(prices), at(9, 30))!
    expect(hourOf(b.start)).toBe(13)
    expect(hourOf(b.end)).toBe(16)
    expect(b.avg).toBeCloseTo(0.08)
  })

  it('includes the running hour but not hours that have ended', () => {
    const b = cheapestBlock(day(prices), at(14, 30))!
    expect(hourOf(b.start)).toBe(14)
  })

  it('shortens the block when fewer than 3 hours are left', () => {
    const b = cheapestBlock(day(prices), at(22, 30))!
    expect(hourOf(b.start)).toBe(22)
    expect(new Date(b.end).getDate()).toBe(6) // ends at midnight
    expect(b.avg).toBeCloseTo(0.3)
  })

  it('prefers negative prices', () => {
    const p = [...prices]; p[19] = -0.05; p[20] = -0.02
    const b = cheapestBlock(day(p), at(17))!
    expect([19, 18]).toContain(hourOf(b.start))
    expect(b.avg).toBeLessThan(0.1)
  })

  it('returns null without hours left', () => {
    expect(cheapestBlock([], at(12))).toBeNull()
    expect(cheapestBlock(day([0.1, 0.2]), at(12))).toBeNull()
  })
})

describe('currentHour', () => {
  it('finds the running hour', () => expect(currentHour(day([0.1, 0.2, 0.3]), at(1, 59))?.price).toBe(0.2))
  it('null outside the data', () => expect(currentHour(day([0.1]), at(5))).toBeNull())
})

describe('priceLevel', () => {
  const hours = day([0.1, 0.2, 0.3]) // average 0.2
  it('low / mid / high vs the day average', () => {
    expect(priceLevel(0.17, hours)).toBe('low')
    expect(priceLevel(0.2, hours)).toBe('mid')
    expect(priceLevel(0.23, hours)).toBe('high')
  })
})
