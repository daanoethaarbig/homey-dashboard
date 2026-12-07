import { useMemo, useRef, useState } from 'react'
import { api } from '../api/rest'
import type { ChartSeries } from '../api/types'
import { axesFor, linesFor, seriesOf, SERIES_COLORS } from '../lib/series'
import { usePolling } from '../lib/hooks'
import type { WidgetProps } from './common'

export const RESOLUTIONS: [string, string][] = [
  ['lastHour', 'Laatste uur'], ['last6Hours', 'Laatste 6 uur'], ['last24Hours', 'Laatste 24 uur'], ['today', 'Vandaag'],
  ['yesterday', 'Gisteren'], ['last7Days', 'Laatste 7 dagen'], ['thisWeek', 'Deze week'], ['last31Days', 'Laatste 31 dagen'],
]

const fmt = (v: number, units?: string) =>
  `${v.toLocaleString('nl-NL', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 })}${units ? ' ' + units : ''}`

type Pt = { t: string; v: number }

/**
 * Homey Insights as a chart. One line: area chart with the current value as hero number (as it always was).
 * Two to four lines (`config.series`): lines with a legend, a second axis on the right for a second unit.
 */
export function EnergyWidget({ widget }: WidgetProps) {
  const { resolution = 'today', icon } = widget.config
  const series = useMemo(() => seriesOf(widget.config), [widget.config])
  const key = series.map((s) => `${s.logUri}|${s.logId}`).join(',')
  const { data, error } = usePolling(series.length ? () => Promise.all(series.map((s) => api.insightEntries(s.logUri, s.logId, resolution))) : null,
    60_000, [key, resolution])
  const title = widget.title || (series.length === 1 ? series[0].title : '') || 'Grafiek'
  const period = RESOLUTIONS.find(([r]) => r === resolution)?.[1] ?? resolution

  const aligned = useMemo(() => linesFor(series, data), [series, data])
  const lines = aligned ?? []
  const points = lines[0] ?? []
  const last = points.at(-1)
  const multi = series.length > 1
  const anyPoints = lines.some((l) => l.length > 0)

  return (
    <div className="tile energy">
      <div className="tile__head">
        <span className="tile__icon">{icon ?? '⚡'}</span>
        <span className="tile__title">{title}</span>
      </div>
      {!series.length && <div className="tile__sub">Kies een Insights-log</div>}
      {series.length > 0 && !aligned && <div className="tile__sub">{error ?? 'Laden…'}</div>}
      {aligned && !anyPoints && <div className="tile__sub">Geen gegevens voor {period.toLowerCase()}</div>}
      {!multi && last && (
        <>
          <div className="energy__hero">{fmt(last.v, series[0].units)} <small>{period.toLowerCase()}</small></div>
          <Chart points={points} units={series[0].units} />
        </>
      )}
      {multi && aligned && anyPoints && <MultiChart series={series} lines={lines} />}
    </div>
  )
}

/** Two to four lines; the first unit on the left axis, a second unit on the right. */
function MultiChart({ series, lines }: { series: ChartSeries[]; lines: Pt[][] }) {
  const ref = useRef<SVGSVGElement>(null)
  const [hoverT, setHoverT] = useState<number | null>(null)
  const W = 300, H = 100, padTop = 6, padBottom = 16
  const axes = axesFor(series)
  const left = 'error' in axes ? null : axes.left
  const right = 'error' in axes ? null : axes.right

  const geo = useMemo(() => {
    const times = lines.flat().map((p) => new Date(p.t).getTime())
    const t0 = Math.min(...times), t1 = Math.max(...times)
    const onRight = (i: number) => !!right && series[i].units === right
    const range = (side: boolean) => {
      const vals = lines.flatMap((l, i) => (onRight(i) === side ? l.map((p) => p.v) : []))
      return { lo: Math.min(0, ...vals), hi: Math.max(...vals, 0) || 1 }
    }
    const leftRange = range(false), rightRange = right ? range(true) : leftRange
    const x = (t: number) => (t1 === t0 ? W / 2 : ((t - t0) / (t1 - t0)) * W)
    const yFor = (i: number) => {
      const r = onRight(i) ? rightRange : leftRange
      return (v: number) => padTop + (1 - (v - r.lo) / (r.hi - r.lo)) * (H - padTop - padBottom)
    }
    const paths = lines.map((l, i) => {
      const y = yFor(i)
      return l.map((p, j) => `${j ? 'L' : 'M'}${x(new Date(p.t).getTime()).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
    })
    const span = t1 - t0
    const label = (t: number) => span > 36 * 3600_000
      ? new Date(t).toLocaleDateString('nl-NL', { weekday: 'short' })
      : new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
    return { t0, t1, x, paths, leftRange, rightRange, ticks: [0, 0.5, 1].map((f) => label(t0 + f * span)) }
  }, [lines, series, right])

  const nearest = (l: Pt[], t: number) => l.reduce<Pt | null>((best, p) =>
    !best || Math.abs(new Date(p.t).getTime() - t) < Math.abs(new Date(best.t).getTime() - t) ? p : best, null)
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    setHoverT(geo.t0 + ((e.clientX - r.left) / r.width) * (geo.t1 - geo.t0))
  }
  const color = (i: number) => series[i].color ?? SERIES_COLORS[i % SERIES_COLORS.length]
  const shown = hoverT === null ? lines.map((l) => l.at(-1) ?? null) : lines.map((l) => nearest(l, hoverT))

  return <>
    <div className="energy__legend">
      {series.map((s, i) => (
        <span key={`${s.logUri}|${s.logId}`}><i style={{ background: color(i) }} />{s.title}{' '}
          <b>{shown[i] ? fmt(shown[i]!.v, s.units) : '–'}</b></span>
      ))}
      {hoverT !== null && <span className="muted">{new Date(hoverT).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
    </div>
    <div className="energy__chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={series.map((s) => s.title).join(', ')}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHoverT(null)}>
        <line x1="0" x2={W} y1={H - padBottom} y2={H - padBottom} className="energy__axis" />
        <line x1="0" x2={W} y1={padTop} y2={padTop} className="energy__grid" />
        {geo.paths.map((d, i) => <path key={i} d={d} className="energy__line" style={{ stroke: color(i) }} vectorEffect="non-scaling-stroke" />)}
        {hoverT !== null && <line x1={geo.x(hoverT)} x2={geo.x(hoverT)} y1={padTop} y2={H - padBottom} className="energy__cross" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="energy__max">{fmt(geo.leftRange.hi, left ?? undefined)}</div>
      {right && <div className="energy__max energy__max--right">{fmt(geo.rightRange.hi, right)}</div>}
      <div className="energy__ticks">{geo.ticks.map((t, i) => <span key={i}>{t}</span>)}</div>
    </div>
  </>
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
