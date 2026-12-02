import { useSyncExternalStore } from 'react'

/** Safari (iPad) still only has the webkit-prefixed fullscreen API. iPhone has none for normal pages. */
type WebkitDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null }
type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => void }

const doc = document as WebkitDoc

/** Opened from the home screen as an app: already full screen, no browser bars. */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

export const canFullscreen = () => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled)

const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement)

export function useIsFullscreen() {
  return useSyncExternalStore((cb) => {
    document.addEventListener('fullscreenchange', cb)
    document.addEventListener('webkitfullscreenchange', cb)
    return () => { document.removeEventListener('fullscreenchange', cb); document.removeEventListener('webkitfullscreenchange', cb) }
  }, isFullscreen)
}

export function enterFullscreen() {
  const el = document.documentElement as WebkitEl
  if (el.requestFullscreen) void el.requestFullscreen().catch(() => {})
  else el.webkitRequestFullscreen?.()
}
