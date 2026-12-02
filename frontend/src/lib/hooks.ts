import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

/** Current time, updated every `intervalMs` (aligned to the second). */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let id: number
    const align = window.setTimeout(() => {
      setNow(new Date())
      id = window.setInterval(() => setNow(new Date()), intervalMs)
    }, 1000 - (Date.now() % 1000))
    return () => { window.clearTimeout(align); window.clearInterval(id) }
  }, [intervalMs])
  return now
}

/** True while the tab is visible (tablet screen on). */
export function usePageVisible() {
  return useSyncExternalStore(
    (cb) => { document.addEventListener('visibilitychange', cb); return () => document.removeEventListener('visibilitychange', cb) },
    () => document.visibilityState === 'visible',
  )
}

/**
 * Loads data now and then every `intervalMs` while the page is visible.
 * Keeps the last good data on errors.
 */
export function usePolling<T>(load: (() => Promise<T>) | null, intervalMs: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const visible = usePageVisible()
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load }) // runs before the polling effect below

  useEffect(() => {
    if (!visible || !loadRef.current) return
    let cancelled = false
    const run = async () => {
      try {
        const d = await loadRef.current!()
        if (!cancelled) { setData(d); setError(null) }
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    const id = window.setInterval(run, intervalMs)
    return () => { cancelled = true; window.clearInterval(id) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, intervalMs, ...deps])

  return { data, error, loading }
}
