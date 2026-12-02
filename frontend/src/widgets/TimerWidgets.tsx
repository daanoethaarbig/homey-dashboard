import { useState } from 'react'
import { useNow } from '../lib/hooks'
import { formatDuration, useTimers, type Alarm } from '../store/timers'
import type { WidgetProps } from './common'

const DAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

// ---------------------------------------------------------------- kitchen timer

export function TimerWidget({ widget, editing }: WidgetProps) {
  const timers = useTimers((s) => s.timers)
  const addTimer = useTimers((s) => s.addTimer)
  const extendTimer = useTimers((s) => s.extendTimer)
  const cancelTimer = useTimers((s) => s.cancelTimer)
  const now = useNow(1000).getTime()
  const [custom, setCustom] = useState('')

  const startCustom = (e: React.FormEvent) => {
    e.preventDefault()
    const min = Number(custom.replace(',', '.'))
    if (min > 0) { addTimer(min * 60_000); setCustom('') }
  }

  return (
    <div className="tile timers">
      <div className="tile__head"><span className="tile__icon">{widget.config.icon ?? '⏲️'}</span><span className="tile__title">{widget.title || 'Timers'}</span></div>
      <div className="timers__list">
        {timers.length === 0 && <div className="tile__sub">Geen timers</div>}
        {[...timers].sort((a, b) => a.endsAt - b.endsAt).map((t) => {
          // `now` can be up to a second old right after starting: never show more than the duration.
          const left = Math.min(t.durationMs, t.endsAt - now)
          return <div key={t.id} className="timers__item">
            <div className="timers__progress" style={{ width: `${(left / t.durationMs) * 100}%` }} />
            <b className="timers__left">{formatDuration(left)}</b>
            <span className="timers__label">{t.label}</span>
            <button className="chip" disabled={editing} onClick={() => extendTimer(t.id, 60_000)}>+1 min</button>
            <button className="chip" disabled={editing} onClick={() => cancelTimer(t.id)} aria-label="Stoppen">✕</button>
          </div>
        })}
      </div>
      <div className="timers__quick">
        {[1, 5, 10, 15].map((m) => <button key={m} className="chip" disabled={editing} onClick={() => addTimer(m * 60_000)}>{m} min</button>)}
        <form onSubmit={startCustom}>
          <input className="chip chip--input" inputMode="decimal" placeholder="min" value={custom} disabled={editing}
            onChange={(e) => setCustom(e.target.value)} aria-label="Aantal minuten" />
          <button className="chip" disabled={editing || !custom}>Start</button>
        </form>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- alarm clock

export function AlarmWidget({ widget, editing }: WidgetProps) {
  const alarms = useTimers((s) => s.alarms)
  const saveAlarm = useTimers((s) => s.saveAlarm)
  const deleteAlarm = useTimers((s) => s.deleteAlarm)
  const [edit, setEdit] = useState<Alarm | null>(null)

  if (edit) {
    const toggleDay = (d: number) => setEdit({ ...edit, days: edit.days.includes(d) ? edit.days.filter((x) => x !== d) : [...edit.days, d] })
    return (
      <div className="tile alarms">
        <div className="alarm-edit">
          <input type="time" value={edit.time} onChange={(e) => setEdit({ ...edit, time: e.target.value })} aria-label="Tijd" />
          <input placeholder="Naam (optioneel)" value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} />
          <div className="alarm-edit__days">
            {WEEK_ORDER.map((d) => (
              <button key={d} className={`chip ${edit.days.includes(d) ? 'chip--on' : ''}`} onClick={() => toggleDay(d)}>{DAYS[d]}</button>
            ))}
          </div>
          <small className="muted">{edit.days.length === 0 ? 'Eenmalig' : 'Herhaalt op de gekozen dagen'}</small>
          <div className="btn-row">
            {alarms.some((a) => a.id === edit.id) && <button className="btn btn--danger" onClick={() => { deleteAlarm(edit.id); setEdit(null) }}>Verwijderen</button>}
            <button className="btn" onClick={() => setEdit(null)}>Annuleren</button>
            <button className="btn btn--primary" disabled={!edit.time} onClick={() => { saveAlarm({ ...edit, enabled: true, lastFired: undefined }); setEdit(null) }}>Opslaan</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="tile alarms">
      <div className="tile__head"><span className="tile__icon">{widget.config.icon ?? '⏰'}</span><span className="tile__title">{widget.title || 'Wekkers'}</span></div>
      <div className="timers__list">
        {alarms.length === 0 && <div className="tile__sub">Geen wekkers</div>}
        {[...alarms].sort((a, b) => a.time.localeCompare(b.time)).map((a) => (
          <div key={a.id} className={`alarms__item ${a.enabled ? '' : 'alarms__item--off'}`}>
            <button className="alarms__time" disabled={editing} onClick={() => setEdit(a)}>
              <b>{a.time}</b>
              <small>{a.label ? `${a.label} · ` : ''}{a.days.length === 0 ? 'eenmalig' : a.days.length === 7 ? 'elke dag' : WEEK_ORDER.filter((d) => a.days.includes(d)).map((d) => DAYS[d]).join(' ')}</small>
            </button>
            <button className={`switch ${a.enabled ? 'switch--on' : ''}`} disabled={editing} aria-label={a.enabled ? 'Uitzetten' : 'Aanzetten'}
              onClick={() => saveAlarm({ ...a, enabled: !a.enabled, lastFired: undefined })}><span /></button>
          </div>
        ))}
      </div>
      <button className="chip" disabled={editing} onClick={() => setEdit({ id: '', time: '07:00', days: [1, 2, 3, 4, 5], enabled: true, label: '' })}>＋ Wekker</button>
    </div>
  )
}
