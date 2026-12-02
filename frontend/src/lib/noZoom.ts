/**
 * The dashboard must never be zoomed in (iPad). iOS ignores `user-scalable=no` for pinching and can zoom
 * on a double tap or when a field gets focus. CSS (touch-action: manipulation, 16px fields) prevents most of it;
 * this blocks the pinch gesture and, should the page still end up zoomed, snaps it back to 100%.
 */
const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')
const BASE = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'

// Safari-only pinch events. Passive: false so preventDefault works.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false })
}
// Two-finger touchmove = pinch on browsers without gesture events.
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

/** Changing the viewport meta makes iOS re-apply initial-scale=1, which undoes a zoom. */
function resetZoom() {
  if (!meta) return
  meta.content = BASE.replace('initial-scale=1', 'initial-scale=1.0001')
  requestAnimationFrame(() => { meta.content = BASE; window.scrollTo({ left: 0, top: window.scrollY }) })
}

let pending = 0
window.visualViewport?.addEventListener('resize', () => {
  if ((window.visualViewport?.scale ?? 1) <= 1.01) return
  window.clearTimeout(pending)
  pending = window.setTimeout(resetZoom, 150)
})
