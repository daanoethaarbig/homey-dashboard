import { describe, expect, it } from 'vitest'
import { noticeText, parseCalendarNotice } from './calendarNotice'

describe('calendar notice', () => {
  it('names the provider on success', () => {
    const n = parseCalendarNotice(new URLSearchParams('provider=microsoft&connected=a@b.nl'))
    expect(noticeText(n).ok).toBe("✓ a@b.nl is verbonden (Outlook). Kies hieronder welke agenda's je wilt zien.")
    expect(noticeText(n).error).toBeUndefined()
  })
  it('names the provider on error', () => {
    const n = parseCalendarNotice(new URLSearchParams('provider=google&error=geweigerd'))
    expect(noticeText(n).error).toBe('Verbinden mislukt (Google): geweigerd')
  })
  it('works without or with an unknown provider', () => {
    expect(noticeText(parseCalendarNotice(new URLSearchParams('connected=x@y.nl'))).ok).toContain('x@y.nl is verbonden.')
    expect(parseCalendarNotice(new URLSearchParams('provider=evil&connected=x')).provider).toBeNull()
  })
  it('ignores Object.prototype keys as provider', () => {
    expect(parseCalendarNotice(new URLSearchParams('provider=constructor&connected=x')).provider).toBeNull()
  })
  it('is empty without params', () => {
    expect(noticeText(parseCalendarNotice(new URLSearchParams('')))).toEqual({ ok: undefined, error: undefined })
  })
})
