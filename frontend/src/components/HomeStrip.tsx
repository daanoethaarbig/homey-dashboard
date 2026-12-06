import { useEffect, useState } from 'react'
import type { WidgetType } from '../api/types'
import { useNow } from '../lib/hooks'
import { openPopup, stripChips, type ChipKind } from '../lib/homeStrip'
import { cheapestBlock, currentHour } from '../lib/prices'
import { rainChip } from '../lib/rain'
import { usePrices } from '../widgets/EnergyPriceWidget'
import { useHouseStatus } from '../widgets/HouseStatusWidget'
import { useRain } from '../widgets/RainWidget'
import { SyntheticWidget } from '../widgets/SyntheticWidget'
import { useWaste } from '../widgets/WasteWidget'

/** Which widget a chip opens, and the size it gets in the pop-up. */
const POPUP: Record<ChipKind, { type: WidgetType; size: { w: number; h: number } }> = {
  rain: { type: 'Rain', size: { w: 6, h: 3 } },
  price: { type: 'EnergyPrice', size: { w: 8, h: 4 } },
  waste: { type: 'Waste', size: { w: 4, h: 4 } },
  unavailable: { type: 'HouseStatus', size: { w: 6, h: 5 } },
  battery: { type: 'HouseStatus', size: { w: 6, h: 5 } },
  lights: { type: 'HouseStatus', size: { w: 6, h: 5 } },
}

/** Home-balk: one line with what matters today. Renders nothing when there is nothing to say. */
export function HomeStrip() {
  const now = useNow(60_000)
  const { data: rain } = useRain()
  const { data: prices } = usePrices()
  const { data: waste } = useWaste()
  const status = useHouseStatus()
  const [chosen, setOpen] = useState<ChipKind | null>(null)

  const hours = prices?.hours ?? []
  const nowHour = currentHour(hours, now)
  const chips = stripChips({
    rain: rain ? rainChip(rain.points, now) : null,
    price: nowHour ? { now: nowHour.price, block: cheapestBlock(hours, now) } : null,
    waste: waste ?? null,
    status: status ?? { lightsOn: [], unavailable: [], lowBattery: [] },
    now,
  })

  // Closes by itself when its chip goes away (e.g. after "Alle lampen uit"); never reopens later.
  const open = openPopup(chosen, chips)
  useEffect(() => { if (chosen && !open) setOpen(null) }, [chosen, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!chips.length) return null
  const popup = open ? POPUP[open] : null
  return <>
    <nav className="home-strip" aria-label="Samenvatting">
      {chips.map((c) => (
        <button key={c.kind} className={`home-strip__chip home-strip__chip--${c.kind}`} onClick={() => setOpen(c.kind)}>
          <span aria-hidden>{c.icon}</span> {c.text}
        </button>
      ))}
    </nav>
    {popup && (
      <div className="overlay overlay--sheet" role="dialog" aria-modal onClick={() => setOpen(null)}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn sheet__close" onClick={() => setOpen(null)} aria-label="Sluiten">✕</button>
          <SyntheticWidget id={`strip:${popup.type}`} type={popup.type} config={{}} editing={false} size={popup.size} />
        </div>
      </div>
    )}
  </>
}
