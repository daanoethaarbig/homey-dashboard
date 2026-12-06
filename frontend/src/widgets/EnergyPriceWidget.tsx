import { api } from '../api/rest'
import { useNow, usePolling } from '../lib/hooks'
import { cheapestBlock, currentHour, euro, hhmm, priceLevel, type PriceHour } from '../lib/prices'
import type { WidgetProps } from './common'

/** Day-ahead prices (EnergyZero). Shared with the Home-balk. */
export const usePrices = () => usePolling(api.energyPrices, 15 * 60_000)

const sameDay = (iso: string, d: Date) => new Date(iso).toDateString() === d.toDateString()

/** Stroomprijs: price now, bars per hour for today (and tomorrow once known), cheapest block. */
export function EnergyPriceWidget({ widget }: WidgetProps) {
  const { data, error } = usePrices()
  const now = useNow(60_000)
  const hours = data?.hours ?? []
  const nowHour = currentHour(hours, now)
  const block = cheapestBlock(hours, now)
  const today = hours.filter((h) => sameDay(h.start, now))

  return (
    <div className="tile price">
      <div className="tile__head">
        <span className="tile__icon">💶</span>
        <span className="tile__title">{widget.title || 'Stroomprijs'}</span>
      </div>
      {!hours.length && <div className="tile__sub">{error ?? (data === undefined ? 'Laden…' : 'Geen prijzen beschikbaar')}</div>}
      {nowHour && (
        <div className="energy__hero">{euro(nowHour.price)} <small>/kWh nu{data?.markup === 0 ? ' · kale prijs incl. btw' : ''}</small></div>
      )}
      {hours.length > 0 && <PriceBars hours={hours} now={now} levelHours={today.length ? today : hours} block={block} />}
      {block && <div className="tile__sub">Goedkoopst: {hhmm(block.start)}–{hhmm(block.end)} ({euro(block.avg)})</div>}
    </div>
  )
}

function PriceBars({ hours, now, levelHours, block }: {
  hours: PriceHour[]; now: Date; levelHours: PriceHour[]; block: { start: string; end: string } | null
}) {
  const W = hours.length * 10, H = 100, bottom = 0
  const lo = Math.min(0, ...hours.map((h) => h.price)), hi = Math.max(0.01, ...hours.map((h) => h.price))
  const y = (v: number) => ((hi - v) / (hi - lo)) * (H - bottom)
  const current = currentHour(hours, now)
  const inBlock = (h: PriceHour) => !!block && h.start >= block.start && new Date(h.start) < new Date(block.end)
  const midnight = hours.findIndex((h, i) => i > 0 && new Date(h.start).getHours() === 0)

  const day0 = new Date(hours[0].start)
  const ticks = [0, 6, 12, 18]
    .map((hr) => ({ hr, i: hours.findIndex((h) => new Date(h.start).getHours() === hr && sameDay(h.start, day0)) }))
    .filter((t) => t.i >= 0)

  return (
    <div className="price__wrap">
    <svg className="price__chart" viewBox={`0 0 ${W} ${H - bottom}`} preserveAspectRatio="none" role="img" aria-label="Stroomprijs per uur">
      {hours.map((h, i) => {
        const top = y(Math.max(h.price, 0)), base = y(Math.min(h.price, 0))
        return (
          <rect key={h.start} x={i * 10 + 1} y={top} width={8} height={Math.max(1, base - top)}
            className={`price__bar price__bar--${priceLevel(h.price, levelHours)} ${inBlock(h) ? 'price__bar--block' : ''} ${h === current ? 'price__bar--now' : ''}`}>
            <title>{hhmm(h.start)} · {euro(h.price)}</title>
          </rect>
        )
      })}
      <line className="energy__axis" x1={0} x2={W} y1={y(0)} y2={y(0)} />
      {midnight > 0 && <line className="energy__grid" x1={midnight * 10} x2={midnight * 10} y1={0} y2={H - bottom} />}
    </svg>
    <div className="price__ticks muted">
      {ticks.map((t) => <span key={t.hr} style={{ left: `${(t.i / hours.length) * 100}%` }}>{String(t.hr).padStart(2, '0')}</span>)}
      {midnight > 0 && <span style={{ left: `${(midnight / hours.length) * 100}%` }}>morgen</span>}
    </div>
    </div>
  )
}
