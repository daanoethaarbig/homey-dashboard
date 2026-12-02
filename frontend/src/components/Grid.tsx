import { useMemo, useRef } from 'react'
import { GridLayout, useContainerWidth, type Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import type { LayoutItem, Widget } from '../api/types'
import { widgetRegistry } from '../widgets/registry'

interface Props {
  widgets: Widget[]
  columns: number
  editing: boolean
  selectedId: number | null
  onSelect: (id: number) => void
  /** Called with positions that differ from the current widgets (editor only). */
  onLayoutChange: (items: LayoutItem[]) => void
}

const MOBILE_BREAKPOINT = 600

export function Grid({ widgets, columns, editing, selectedId, onSelect, onLayoutChange }: Props) {
  const { width, containerRef, mounted } = useContainerWidth()
  // Tap-to-select via pointer events: on touch screens the drag library cancels touchstart, so 'click' never fires.
  // A tap = pointer released within 8 px of where it went down (a drag moves further).
  const tap = useRef<{ id: number; x: number; y: number } | null>(null)

  const layout = useMemo<Layout>(() => widgets.map((w) => {
    const def = widgetRegistry[w.type]
    return { i: String(w.id), x: w.x, y: w.y, w: w.w, h: w.h, minW: def?.minSize?.w ?? 1, minH: def?.minSize?.h ?? 1 }
  }), [widgets])

  // Square-ish cells: row height follows column width, within sensible bounds for touch.
  const margin = 10
  const colWidth = (width - margin * (columns + 1)) / columns
  const rowHeight = Math.round(Math.min(140, Math.max(64, colWidth)))

  const handleLayoutChange = (next: Layout) => {
    if (!editing) return
    const byId = new Map(widgets.map((w) => [String(w.id), w]))
    const changed = next.filter((l) => {
      const w = byId.get(l.i)
      return w && (w.x !== l.x || w.y !== l.y || w.w !== l.w || w.h !== l.h)
    })
    if (changed.length) onLayoutChange(next.map((l) => ({ id: Number(l.i), x: l.x, y: l.y, w: l.w, h: l.h })))
  }

  const render = (w: Widget) => {
    const def = widgetRegistry[w.type]
    const Component = def?.component
    return (
      <div key={w.id} className={`grid-item ${editing ? 'grid-item--editing' : ''} ${selectedId === w.id ? 'grid-item--selected' : ''}`}
        onPointerDown={editing ? (e) => { tap.current = { id: w.id, x: e.clientX, y: e.clientY } } : undefined}
        onPointerUp={editing ? (e) => {
          const t = tap.current
          tap.current = null
          if (t?.id === w.id && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 8) onSelect(w.id)
        } : undefined}>
        {Component ? <Component widget={w} editing={editing} /> : <div className="tile">Onbekend type {w.type}</div>}
      </div>
    )
  }

  // Phones in view mode: a simple two-column flow in reading order instead of a tiny 12-column grid.
  if (mounted && !editing && width < MOBILE_BREAKPOINT) {
    const sorted = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x)
    return (
      <div ref={containerRef} className="mobile-grid">
        {sorted.map((w) => (
          <div key={w.id} className="mobile-grid__cell" style={{ gridColumn: w.w >= columns / 2 ? 'span 2' : undefined }}>
            {render(w)}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div ref={containerRef} className="grid-container">
      {mounted && (
        <GridLayout
          width={width}
          layout={layout}
          gridConfig={{ cols: columns, rowHeight, margin: [margin, margin] }}
          dragConfig={{ enabled: editing, cancel: 'input,select,button,textarea' }}
          resizeConfig={{ enabled: editing, handles: ['se'] }}
          onLayoutChange={handleLayoutChange}
        >
          {widgets.map(render)}
        </GridLayout>
      )}
    </div>
  )
}

