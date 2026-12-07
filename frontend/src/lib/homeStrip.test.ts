import { describe, expect, it } from 'vitest'
import type { HouseStatus } from './houseStatus'
import { openPopup, stripChips } from './homeStrip'

const item = (id: string) => ({ deviceId: id, name: id, zoneName: null })
const status = (on: number, unavailable: number, battery: number): HouseStatus => ({
  lightsOn: Array.from({ length: on }, (_, i) => item(`l${i}`)),
  unavailable: Array.from({ length: unavailable }, (_, i) => item(`u${i}`)),
  lowBattery: Array.from({ length: battery }, (_, i) => ({ ...item(`b${i}`), battery: 5 })),
})
const now = new Date(2026, 11, 5, 9, 0)
const block = { start: new Date(2026, 11, 5, 13).toISOString(), end: new Date(2026, 11, 5, 16).toISOString() }

describe('stripChips', () => {
  it('all chips in fixed order', () => {
    const chips = stripChips({
      rain: 'Droog tot 17:40', price: { now: 0.21, block }, waste: [{ date: '2026-12-06', type: 'GFT' }],
      status: status(9, 2, 1), now,
    })
    expect(chips.map((c) => [c.kind, c.text])).toEqual([
      ['rain', 'Droog tot 17:40'],
      ['price', '€0,21 · goedkoopst 13–16u'],
      ['waste', 'Morgen: GFT'],
      ['unavailable', '2 onbereikbaar'],
      ['battery', '1 batterij leeg'],
      ['lights', '9 lampen aan'],
    ])
  })

  it('singular and plural', () => {
    const chips = stripChips({ rain: null, price: null, waste: null, status: status(1, 0, 2), now })
    expect(chips.map((c) => c.text)).toEqual(['2 batterijen leeg', '1 lamp aan'])
  })

  it('hides what has nothing to say', () => {
    const chips = stripChips({ rain: null, price: null, waste: [{ date: '2026-12-08', type: 'GFT' }], status: status(0, 0, 0), now })
    expect(chips).toEqual([])
  })

  it('price without a cheapest block', () => {
    const chips = stripChips({ rain: null, price: { now: 0.3, block: null }, waste: null, status: status(0, 0, 0), now })
    expect(chips.map((c) => c.text)).toEqual(['€0,30'])
  })

  it('waste today wins over tomorrow; several types on one day are joined', () => {
    const chips = stripChips({
      rain: null, price: null, status: status(0, 0, 0), now,
      waste: [{ date: '2026-12-05', type: 'Plastic, metaal en drankkartons' }, { date: '2026-12-05', type: 'Oud papier' }, { date: '2026-12-06', type: 'GFT' }],
    })
    expect(chips.map((c) => c.text)).toEqual(['Vandaag: PMD + Papier'])
  })
})

describe('openPopup', () => {
  const chips = stripChips({ rain: null, price: null, waste: null, status: status(1, 0, 0), now })
  it('keeps the pop-up while its chip is there', () => expect(openPopup('lights', chips)).toBe('lights'))
  it('closes it when its chip has gone', () => expect(openPopup('lights', [])).toBeNull())
  it('nothing open', () => expect(openPopup(null, chips)).toBeNull())
})
