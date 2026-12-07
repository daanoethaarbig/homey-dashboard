import { describe, expect, it } from 'vitest'
import { wasteDayLabel, wasteStyle } from './waste'

describe('wasteStyle', () => {
  it.each([
    ['Groente-, fruit- en tuinafval', 'GFT'],
    ['GFT', 'GFT'],
    ['Oud papier', 'Papier'],
    ['Plastic, metaal en drankkartons', 'PMD'],
    ['PMD-zak', 'PMD'],
    ['Restafval', 'Rest'],
  ])('%s → %s', (title, label) => expect(wasteStyle(title).label).toBe(label))

  it('unknown types keep their title with a bin icon', () => {
    expect(wasteStyle('Kerstbomen')).toEqual({ icon: '🗑', color: '#8a93a0', label: 'Kerstbomen' })
  })
})

describe('wasteDayLabel', () => {
  const now = new Date(2026, 11, 5, 18, 0) // zaterdag
  it('today, tomorrow, later', () => {
    expect(wasteDayLabel('2026-12-05', now)).toBe('Vandaag')
    expect(wasteDayLabel('2026-12-06', now)).toBe('Morgen')
    expect(wasteDayLabel('2026-12-08', now)).toBe('di 8 dec')
  })
})
