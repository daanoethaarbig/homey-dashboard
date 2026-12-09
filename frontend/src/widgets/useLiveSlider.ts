import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type PointerEvent, type TouchEvent } from 'react'

/**
 * A slider that already acts while you drag it, not only on release.
 *
 * Values are sent at most once per `intervalMs`, and never more than one request at a time:
 * while one is underway only the newest value waits, so a slow device is not flooded with steps.
 * On release the final value is always sent. The dragged value stays on screen until that last
 * request is done, so the slider does not jump back to an older value in between.
 */
export function useLiveSlider(send: (v: number) => Promise<unknown>, intervalMs = 150) {
  const [draft, setDraft] = useState<number | null>(null)
  const sendRef = useRef(send)
  sendRef.current = send
  const s = useRef({
    pending: null as number | null,
    lastSent: null as number | null,
    lastAt: 0,
    busy: false,
    released: false,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  }).current

  useEffect(() => () => clearTimeout(s.timer), [s])

  const pump = () => {
    if (s.busy) return
    if (s.pending === null || s.pending === s.lastSent) {
      s.pending = null
      if (s.released) { s.released = false; setDraft(null) }
      return
    }
    const wait = s.lastAt + intervalMs - Date.now()
    if (wait > 0 && !s.released) {
      if (s.timer === undefined) s.timer = setTimeout(() => { s.timer = undefined; pump() }, wait)
      return
    }
    clearTimeout(s.timer); s.timer = undefined
    const v = s.pending
    s.pending = null; s.busy = true; s.lastSent = v; s.lastAt = Date.now()
    void Promise.resolve()
      .then(() => sendRef.current(v))
      .catch(() => { s.lastSent = null })
      .finally(() => { s.busy = false; pump() })
  }

  const change = (v: number) => {
    s.released = false
    setDraft(v)
    s.pending = v
    pump()
  }

  const release = (v: number) => {
    if (draft === null && s.pending === null && !s.busy) return // nothing was dragged
    s.released = true
    s.pending = v
    pump()
  }

  const target = (e: { target: EventTarget }) => Number((e.target as HTMLInputElement).value)

  return {
    draft,
    /** Spread onto the <input type="range">. */
    handlers: {
      onChange: (e: ChangeEvent<HTMLInputElement>) => change(Number(e.target.value)),
      onPointerUp: (e: PointerEvent<HTMLInputElement>) => release(target(e)),
      onPointerCancel: (e: PointerEvent<HTMLInputElement>) => release(target(e)),
      // Old Safari (iOS 12) has no pointer events; a second release after pointerup is harmless.
      onTouchEnd: (e: TouchEvent<HTMLInputElement>) => release(target(e)),
      onTouchCancel: (e: TouchEvent<HTMLInputElement>) => release(target(e)),
      onKeyUp: (e: KeyboardEvent<HTMLInputElement>) => release(target(e)),
      onBlur: (e: FocusEvent<HTMLInputElement>) => release(target(e)),
    },
  }
}
