/**
 * OAuth login (Google, Microsoft) in a popup window instead of navigating away.
 * The server's callback still redirects to /instellingen/agendas?provider=…&connected=…|error=…;
 * when that page loads inside the popup it hands the query to the opener and closes itself.
 */

export const OAUTH_RESULT = 'homeydash:oauth-result'
const POPUP_NAME = 'homeydash-oauth'
const WIDTH = 500
const HEIGHT = 700

/** Sent from the popup to the page that opened it. `query` is the callback's query string. */
export interface OAuthResult { type: typeof OAUTH_RESULT; query: string }

export function isOAuthResult(data: unknown): data is OAuthResult {
  return typeof data === 'object' && data !== null &&
    (data as OAuthResult).type === OAUTH_RESULT && typeof (data as OAuthResult).query === 'string'
}

interface Geometry { screenX: number; screenY: number; outerWidth: number; outerHeight: number }

export function popupFeatures(w: Geometry): string {
  const left = Math.round(w.screenX + (w.outerWidth - WIDTH) / 2)
  const top = Math.round(w.screenY + (w.outerHeight - HEIGHT) / 2)
  return `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`
}

interface PopupLike { location: { href: string }; closed: boolean; close: () => void }
interface Deps {
  open: (url: string, name: string, features: string) => PopupLike | null
  navigate: (url: string) => void
  geometry: Geometry
}

const browserDeps = (): Deps => ({
  open: (url, name, features) => window.open(url, name, features),
  navigate: (url) => { window.location.href = url },
  geometry: window,
})

/**
 * Opens the popup right away (still inside the click, so popup blockers allow it), then loads the
 * login URL into it. A blocked popup falls back to the old behaviour: this tab goes to the login page.
 * Returns the popup, or null when this tab navigates.
 */
export async function startOAuthLogin(getUrl: () => Promise<string>, deps: Deps = browserDeps()): Promise<PopupLike | null> {
  const popup = deps.open('', POPUP_NAME, popupFeatures(deps.geometry))
  let url: string
  try { url = await getUrl() }
  catch (e) { popup?.close(); throw e }
  if (!popup || popup.closed) { deps.navigate(url); return null }
  popup.location.href = url
  return popup
}

/**
 * After the callback redirect: broadcasts the result to every open page of the dashboard (on this
 * address) and, when this window is the login popup, closes it. A BroadcastChannel is used instead of
 * window.opener, because a login page with a strict Cross-Origin-Opener-Policy can cut the popup loose
 * from its opener. Returns true when this window is the popup (the caller then renders nothing else).
 */
export function finishOAuthPopup(search: string): boolean {
  if (!/[?&](provider|connected|error)=/.test(search)) return false
  // Always broadcast: even a popup that lost both its opener and its name still updates the page behind it.
  try {
    const channel = new BroadcastChannel(OAUTH_RESULT)
    channel.postMessage({ type: OAUTH_RESULT, query: search } satisfies OAuthResult)
    channel.close()
  } catch { return false } // no BroadcastChannel: show the result here instead
  const isPopup = window.name === POPUP_NAME || (window.opener != null && window.opener !== window)
  if (!isPopup) return false // popup was blocked and this tab did the login itself: show the result here
  window.close()
  return true
}

/** Calls `onResult` with the callback query whenever a login popup finishes. Returns an unsubscribe function. */
export function onOAuthResult(onResult: (query: string) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(OAUTH_RESULT)
  channel.onmessage = (e: MessageEvent) => { if (isOAuthResult(e.data)) onResult(e.data.query) }
  return () => channel.close()
}
