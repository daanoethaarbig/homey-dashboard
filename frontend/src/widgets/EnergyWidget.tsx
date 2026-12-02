import { useMemo, useRef, useState } from 'react'
import { api } from '../api/rest'
import type { InsightPoint } from '../api/types'
import { usePolling } from '../lib/hooks'
import type { WidgetProps } from './common'

export const RESOLUTIONS: [string, string][] = [
  ['lastHour', 'Laatste uur'], ['last6Hours', 'Laatste 6 uur'], ['last24Hours', 'Laatste 24 uur'], ['today', 'Vandaag'],
  ['yesterday', 'Gisteren'], ['last7Days', 'Laatste 7 dagen'], ['thisWeek', 'Deze week'], ['last31Days', 'Laatste 31 dagen'],
]

const fmt = (v: number, units?: string) =>
  `${v.toLocaleString('nl-NL', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 })}${units ? ' ' + units : ''}`

/** One series from Homey Insights: area chart with crosshair + tooltip, current value as hero number. */
export function EnergyWidget({ widget }: WidgetProps) {
  const { logUri, logId, logTitle, units, resolution = 'today', icon } = widget.config
  const { data, error } = usePolling(logUri && logId ? () => api.insightEntries(logUri, logId, resolution) : null, 60_000, [logUri, logId, resolution])
  const title = widget.title || logTitle || 'Grafiek'
  const period = RESOLUTIONS.find(([r]) => r === resolution)?.[1] ?? resolution

  const points = useMemo(() => (data ?? []).filter((p): p is InsightPoint & { v: number } => p.v !== null), [data])
  const last = points.at(-1)

  return (
    <div className="tile energy">
      <div className="tile__head">
        <span className="tile__icon">{icon ?? '⚡'}</span>
        <span className="tile__title">{title}</span>
      </div>
      {!logUri && <div className="tile__sub">Kies een Insights-log</div>}
      {logUri && !data && <div className="tile__sub">{error ?? 'Laden…'}</div>}
      {data && points.length === 0 && <div className="tile__sub">Geen gegevens voor {period.toLowerCase()}</div>}
      {last && (
        <>
          <div className="energy__hero">{fmt(last.v, units)} <small>{period.toLowerCase()}</small></div>
          <Chart points={points} units={units} />
        </>
      )}
    </div>
  )
}

function Chart({ points, units }: { points: { t: string; v: number }[]; units?: string }) {
  const ref = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const W = 300, H = 100, padTop = 6, padBottom = 16

  const { path, area, xs, ys, min, max, ticks } = useMemo(() => {
    const times = points.map((p) => new Date(p.t).getTime())
    const t0 = times[0], t1 = times.at(-1)!
    const vals = points.map((p) => p.v)
    const lo = Math.min(0, ...vals), hi = Math.max(...vals) || 1
    const x = (t: number) => (t1 === t0 ? W / 2 : ((t - t0) / (t1 - t0)) * W)
    const y = (v: number) => padTop + (1 - (v - lo) / (hi - lo)) * (H - padTop - padBottom)
    const xs = times.map(x), ys = vals.map(y)
    const path = xs.map((px, i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${ys[i].toFixed(1)}`).join('')
    const area = `${path}L${xs.at(-1)!.toFixed(1)},${H - padBottom}L${xs[0].toFixed(1)},${H - padBottom}Z`
    const span = t1 - t0
    const label = (t: number) => span > 36 * 3600_000
      ? new Date(t).toLocaleDateString('nl-NL', { weekday: 'short' })
      : new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
    const ticks = [0, 0.5, 1].map((f) => ({ x: f * W, text: label(t0 + f * span) }))
    return { path, area, xs, ys, min: lo, max: hi, ticks }
  }, [points])

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    let best = 0
    for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - px) < Math.abs(xs[best] - px)) best = i
    setHover(best)
  }

  const hp = hover !== null ? points[hover] : null
  return (
    <div className="energy__chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Grafiek, van ${fmt(min, units)} tot ${fmt(max, units)}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - padBottom} y2={H - padBottom} className="energy__axis" />
        <line x1="0" x2={W} y1={padTop} y2={padTop} className="energy__grid" />
        <path d={area} className="energy__area" />
        <path d={path} className="energy__line" vectorEffect="non-scaling-stroke" />
        {hp && <line x1={xs[hover!]} x2={xs[hover!]} y1={padTop} y2={H - padBottom} className="energy__cross" vectorEffect="non-scaling-stroke" />}
      </svg>
      {hp && (
        <div className="energy__dot" style={{ left: `${(xs[hover!] / W) * 100}%`, top: `${(ys[hover!] / H) * 100}%` }} />
      )}
      {hp && (
        <div className="energy__tip" style={{ left: `${Math.min(80, Math.max(20, (xs[hover!] / W) * 100))}%` }}>
          <b>{fmt(hp.v, units)}</b> {new Date(hp.t).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
        </div>
      )}
      <div className="energy__max">{fmt(max, units)}</div>
      <div className="energy__ticks">{ticks.map((t, i) => <span key={i}>{t.text}</span>)}</div>
    </div>
  )
}
