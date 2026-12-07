/** Icon, colour and short label for a waste type, from keywords in the calendar event's title. */
export function wasteStyle(type: string): { icon: string; color: string; label: string } {
  const t = type.toLowerCase()
  if (/gft|groente/.test(t)) return { icon: '🍂', color: '#3ecf8e', label: 'GFT' }
  if (/papier/.test(t)) return { icon: '📰', color: '#4aa3ff', label: 'Papier' }
  if (/pmd|plastic|pbd/.test(t)) return { icon: '🧴', color: '#f5a524', label: 'PMD' }
  if (/rest/.test(t)) return { icon: '🗑', color: '#8a93a0', label: 'Rest' }
  return { icon: '🗑', color: '#8a93a0', label: type }
}

/** "Vandaag", "Morgen" or e.g. "di 8 dec" for a "yyyy-MM-dd" date. */
export function wasteDayLabel(date: string, now: Date): string {
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000)
  if (diff === 0) return 'Vandaag'
  if (diff === 1) return 'Morgen'
  return day.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })
}
