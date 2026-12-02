import { useNavigate } from 'react-router-dom'
import { api } from '../api/rest'
import { useDashboards } from '../store/dashboards'
import { useDevices } from '../store/devices'
import { Tile, useAction, type WidgetProps } from './common'

export function FlowButtonWidget({ widget, editing }: WidgetProps) {
  const { flowId, advanced = false, icon } = widget.config
  const flowName = useDevices((s) => s.flows?.find((f) => f.id === flowId)?.name)
  const { status, error, run } = useAction()
  return (
    <Tile
      icon={icon ?? '▶️'}
      title={widget.title || flowName || 'Flow'}
      subtitle={error ?? (status === 'ok' ? 'Gestart' : undefined)}
      status={status}
      onClick={editing || !flowId ? undefined : () => run(() => api.triggerFlow(flowId, advanced))}
    />
  )
}

export function MoodButtonWidget({ widget, editing }: WidgetProps) {
  const { moodId, icon } = widget.config
  const moodName = useDevices((s) => s.moods?.find((m) => m.id === moodId)?.name)
  const { status, error, run } = useAction()
  return (
    <Tile
      icon={icon ?? '🎨'}
      title={widget.title || moodName || 'Mood'}
      subtitle={error ?? (status === 'ok' ? 'Geactiveerd' : undefined)}
      status={status}
      onClick={editing || !moodId ? undefined : () => run(() => api.activateMood(moodId))}
    />
  )
}

/** Opens another page or dashboard. Links by slug so the link survives export/import. */
export function NavTileWidget({ widget, editing }: WidgetProps) {
  const { targetDashboard, targetPage, icon } = widget.config
  const navigate = useNavigate()
  const dashboards = useDashboards((s) => s.dashboards)
  const dash = dashboards?.find((d) => d.slug === targetDashboard)
  const page = dash?.pages.find((p) => p.slug === targetPage) ?? dash?.pages[0]
  const broken = !!dashboards && (!dash || !page)

  return (
    <Tile
      icon={icon ?? '➡️'}
      title={widget.title || page?.name || dash?.name || 'Navigatie'}
      subtitle={broken ? 'Doel bestaat niet meer' : undefined}
      className="tile--nav"
      onClick={editing || !dash || !page ? undefined : () => navigate(`/d/${dash.slug}/${page.slug}`)}
    />
  )
}
