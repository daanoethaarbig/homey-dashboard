const PROVIDER_NAMES: Record<string, string> = { google: 'Google', microsoft: 'Outlook' }

export interface CalendarNotice { connected: string | null; error: string | null; provider: string | null }

/** Reads the result of an OAuth redirect (`?provider=…&connected=…|error=…`) from the query string. */
export function parseCalendarNotice(params: URLSearchParams): CalendarNotice {
  const p = params.get('provider')
  return { connected: params.get('connected'), error: params.get('error'), provider: p && Object.hasOwn(PROVIDER_NAMES, p) ? PROVIDER_NAMES[p] : null }
}

export function noticeText(n: CalendarNotice): { ok?: string; error?: string } {
  const suffix = n.provider ? ` (${n.provider})` : ''
  return {
    ok: n.connected ? `✓ ${n.connected} is verbonden${suffix}. Kies hieronder welke agenda's je wilt zien.` : undefined,
    error: n.error ? `Verbinden mislukt${suffix}: ${n.error}` : undefined,
  }
}
