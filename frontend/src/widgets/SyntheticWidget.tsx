import { useMemo } from 'react'
import type { Widget, WidgetConfig, WidgetType } from '../api/types'
import { widgetRegistry } from './registry'

/**
 * Renders a registry widget without a stored Widget row (Zoneschermen, Home, Home-balk pop-ups).
 * `size` is the grid size the widget believes it has (some widgets show more when larger).
 */
export function SyntheticWidget({ id, type, config, editing, title = '', size }: {
  id: string; type: WidgetType; config: WidgetConfig; editing: boolean; title?: string; size?: { w: number; h: number }
}) {
  const w = size?.w ?? 1, h = size?.h ?? 1
  const widget = useMemo<Widget>(() => ({ id: syntheticId(id), pageId: 0, type, x: 0, y: 0, w, h, title, config }), [id, type, config, title, w, h])
  const Component = widgetRegistry[type].component
  return <div className={editing ? 'grid-item grid-item--editing' : 'grid-item'}><Component widget={widget} editing={editing} /></div>
}

/** Stable negative number per string id: never collides with stored widgets. */
function syntheticId(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return -Math.abs(h) - 1
}
