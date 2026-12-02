import { create } from 'zustand'

/** Timers and alarms live on this screen (localStorage), like on a Nest Hub. They survive a page reload. */
export interface KitchenTimer { id: string; label: string; endsAt: number; durationMs: number }
export interface Alarm { id: string; time: string; days: number[]; enabled: boolean; label: string; lastFired?: string }
export interface Ringing { key: string; kind: 'timer' | 'alarm'; label: string; sourceId: string }

const KEY = 'homeydash.timers.v1'
interface Persisted { timers: KitchenTimer[]; alarms: Alarm[] }

function read(): Persisted {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '') as Persisted
    return { timers: p.timers ?? [], alarms: p.alarms ?? [] }
  } catch { return { timers: [], alarms: [] } }
}

interface TimerState extends Persisted {
  ringing: Ringing[]
  addTimer: (ms: number, label?: string) => void
  extendTimer: (id: string, ms: number) => void
  cancelTimer: (id: string) => void
  saveAlarm: (a: Alarm) => void
  deleteAlarm: (id: string) => void
  /** Called every second by the RingOverlay: moves finished timers / due alarms to `ringing`. */
  tick: (now: Date) => void
  dismiss: (key: string) => void
  snooze: (key: string, minutes: number) => void
}

const uid = () => Math.random().toString(36).slice(2, 9)
const dateKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export const useTimers = create<TimerState>((set, get) => {
  const persist = () => {
    const { timers, alarms } = get()
    try { localStorage.setItem(KEY, JSON.stringify({ timers, alarms })) } catch { /* ignore */ }
  }
  const update = (fn: (s: TimerState) => Partial<TimerState>) => { set(fn); persist() }

  return {
    ...read(),
    ringing: [],
    addTimer: (ms, label = '') => update((s) => ({
      timers: [...s.timers, { id: uid(), label, endsAt: Date.now() + ms, durationMs: ms }],
    })),
    extendTimer: (id, ms) => update((s) => ({
      timers: s.timers.map((t) => (t.id === id ? { ...t, endsAt: t.endsAt + ms, durationMs: t.durationMs + ms } : t)),
    })),
    cancelTimer: (id) => update((s) => ({ timers: s.timers.filter((t) => t.id !== id) })),
    saveAlarm: (a) => update((s) => ({
      alarms: s.alarms.some((x) => x.id === a.id) ? s.alarms.map((x) => (x.id === a.id ? a : x)) : [...s.alarms, { ...a, id: a.id || uid() }],
    })),
    deleteAlarm: (id) => update((s) => ({ alarms: s.alarms.filter((a) => a.id !== id) })),

    tick: (now) => {
      const s = get()
      const nowMs = now.getTime()
      const ring: Ringing[] = []
      const done = s.timers.filter((t) => t.endsAt <= nowMs)
      for (const t of done) ring.push({ key: `t:${t.id}`, kind: 'timer', label: t.label || 'Timer', sourceId: t.id })

      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      const today = dateKey(now)
      const firing = s.alarms.filter((a) => a.enabled && a.time === hhmm && a.lastFired !== today
        && (a.days.length === 0 || a.days.includes(now.getDay())))
      for (const a of firing) ring.push({ key: `a:${a.id}:${today}`, kind: 'alarm', label: a.label || `Wekker ${a.time}`, sourceId: a.id })

      if (!ring.length) return
      update((st) => ({
        timers: st.timers.filter((t) => !done.includes(t)),
        // One-off alarms (no days) switch off after ringing.
        alarms: st.alarms.map((a) => (firing.includes(a) ? { ...a, lastFired: today, enabled: a.days.length > 0 } : a)),
        ringing: [...st.ringing, ...ring.filter((r) => !st.ringing.some((x) => x.key === r.key))],
      }))
    },
    dismiss: (key) => set((s) => ({ ringing: s.ringing.filter((r) => r.key !== key) })),
    snooze: (key, minutes) => {
      const r = get().ringing.find((x) => x.key === key)
      get().dismiss(key)
      if (r) get().addTimer(minutes * 60_000, `${r.label} (snooze)`)
    },
  }
})

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}
