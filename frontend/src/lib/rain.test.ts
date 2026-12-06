import { describe, expect, it } from 'vitest'
import { rainChip, rainIntensity, rainSummary, type RainPoint } from './rain'

/** 24 points of 5 minutes from `start` ("HH:mm"), mm/h per index from `mm`. */
function series(start: string, mm: (i: number) => number): RainPoint[] {
  const [h, m] = start.split(':').map(Number)
  return Array.from({ length: 24 }, (_, i) => {
    const t = (h * 60 + m + i * 5) % 1440
    return { time: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, mmPerHour: mm(i) }
  })
}
const at = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return new Date(2026, 11, 5, h, m) }

describe('rainSummary', () => {
  it('all dry', () => expect(rainSummary(series('15:00', () => 0), at('15:01'))).toBe('Komende 2 uur droog'))
  it('dry now, rain later', () =>
    expect(rainSummary(series('15:00', (i) => (i >= 15 ? 1 : 0)), at('15:01'))).toBe('Regen vanaf 16:15 (licht)'))
  it('raining now, dry later', () =>
    expect(rainSummary(series('15:00', (i) => (i < 10 ? 3 : 0)), at('15:01'))).toBe('Regent nu, droog om 15:50'))
  it('raining the whole window', () =>
    expect(rainSummary(series('15:00', () => 12), at('15:01'))).toBe('Regent nu, de komende 2 uur'))
  it('no data', () => expect(rainSummary([], at('15:00'))).toBeNull())
  it('drops points in the past and handles midnight', () => {
    // 23:30..01:25; now 23:52: first points are past, rain from 00:10
    const pts = series('23:30', (i) => (i < 4 ? 5 : i >= 8 ? 0.5 : 0))
    expect(rainSummary(pts, at('23:52'))).toBe('Regen vanaf 00:10 (licht)')
  })
})

describe('rainChip', () => {
  it('dry then rain', () => expect(rainChip(series('15:00', (i) => (i >= 20 ? 1 : 0)), at('15:00'))).toBe('Droog tot 16:40'))
  it('raining now', () => expect(rainChip(series('15:00', () => 2), at('15:00'))).toBe('Regent nu'))
  it('dry all window', () => expect(rainChip(series('15:00', () => 0), at('15:00'))).toBe('Droog'))
  it('no data', () => expect(rainChip([], at('15:00'))).toBeNull())
})

describe('rainIntensity', () => {
  it('thresholds', () => {
    expect(rainIntensity(2.4)).toBe('licht')
    expect(rainIntensity(2.5)).toBe('matig')
    expect(rainIntensity(10)).toBe('zwaar')
  })
})
