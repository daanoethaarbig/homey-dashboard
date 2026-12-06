import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import type { LayoutItem, Page, Widget, WidgetType } from '../api/types'
import { api } from '../api/rest'
import { useDashboards } from '../store/dashboards'
import { useDevices } from '../store/devices'
import { Grid } from '../components/Grid'
import { TopBar } from '../components/TopBar'
import { SettingsPanel } from '../components/SettingsPanel'
import { ManagePanel } from '../components/ManagePanel'
import { PinGate } from '../components/PinGate'
import { widgetRegistry, widgetTypes } from '../widgets/registry'

/** /d/:dash/:page (view) and /d/:dash/:page/edit (editor). */
export function PageScreen({ editing }: { editing: boolean }) {
  const { dash: dashSlug, page: pageSlug } = useParams()
  const dashboards = useDashboards((s) => s.dashboards)
  const dashboard = dashboards?.find((d) => d.slug === dashSlug)
  const summary = dashboard?.pages.find((p) => p.slug === pageSlug)

  if (!dashboards) return <div className="center muted">Laden…</div>
  if (!dashboard) return <Navigate to="/d" replace />
  if (!summary) return <Navigate to={`/d/${dashboard.slug}`} replace />

  const screen = <PageLoader key={summary.id} pageId={summary.id} editing={editing} />
  return editing ? <PinGate cancelTo={`/d/${dashboard.slug}/${summary.slug}`}>{screen}</PinGate> : screen
}

function PageLoader({ pageId, editing }: { pageId: number; editing: boolean }) {
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { dash: dashSlug } = useParams()
  const dashboard = useDashboards((s) => s.dashboards?.find((d) => d.slug === dashSlug))
  const loadDevices = useDevices((s) => s.loadDevices)
  const loadFlows = useDevices((s) => s.loadFlows)
  const loadMoods = useDevices((s) => s.loadMoods)
  const flowsLoaded = useDevices((s) => s.flows !== null)
  const moodsLoaded = useDevices((s) => s.moods !== null)

  useEffect(() => {
    api.page(pageId).then(setPage).catch((e: Error) => setError(e.message))
  }, [pageId])

  // Metadata for names/units. Flows and moods only when this page uses them.
  useEffect(() => { loadDevices().catch(() => { /* status bar shows Homey offline */ }) }, [loadDevices])
  useEffect(() => {
    if (!page) return
    if (!flowsLoaded && page.widgets.some((w) => w.type === 'FlowButton')) loadFlows().catch(() => {})
    if (!moodsLoaded && page.widgets.some((w) => w.type === 'MoodButton')) loadMoods().catch(() => {})
  }, [page, flowsLoaded, moodsLoaded, loadFlows, loadMoods])

  if (error) return <div className="center error">{error}</div>
  if (!page || !dashboard) return <div className="center muted">Laden…</div>
  if (!editing) return <ViewScreen page={page} />

  return (
    <div className="screen screen--editing">
      <TopBar dashboard={dashboard} pageSlug={page.slug} editing={editing} />
      <Editor page={page} setPage={setPage} />
    </div>
  )
}

/**
 * View mode. Swiping left/right goes to the next/previous page of the dashboard.
 */
function ViewScreen({ page }: { page: Page }) {
  const { dash: dashSlug } = useParams()
  const dashboard = useDashboards((s) => s.dashboards?.find((d) => d.slug === dashSlug))!
  const navigate = useNavigate()
  const start = useRef<{ x: number; y: number; t: number } | null>(null)

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    // Sliders, the chart and scrolling lists keep their own horizontal gestures.
    const own = (e.target as Element).closest('input, select, .energy__chart')
    start.current = e.touches.length === 1 && !own ? { x: t.clientX, y: t.clientY, t: Date.now() } : null
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = start.current
    start.current = null
    if (!s) return
    const t = e.changedTouches[0]
    const dx = t.clientX - s.x, dy = t.clientY - s.y
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s.t > 800) return
    const pages = dashboard.pages
    const i = pages.findIndex((p) => p.id === page.id)
    const next = pages[i + (dx < 0 ? 1 : -1)]
    if (next) navigate(`/d/${dashboard.slug}/${next.slug}`)
  }

  return (
    <div className="screen screen--view" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <TopBar dashboard={dashboard} pageSlug={page.slug} editing={false} />
      <main className="content">
        {page.widgets.length === 0
          ? <p className="center muted">Deze pagina is nog leeg. Tik op ✎ om widgets toe te voegen.</p>
          : <Grid widgets={page.widgets} columns={page.columns} editing={false} selectedId={null}
              onSelect={() => {}} onLayoutChange={() => {}} />}
      </main>
      {dashboard.pages.length > 1 && (
        <div className="page-dots" aria-hidden>
          {dashboard.pages.map((p) => <span key={p.id} className={p.id === page.id ? 'page-dots--on' : ''} />)}
        </div>
      )}
    </div>
  )
}

function Editor({ page, setPage }: { page: Page; setPage: (p: Page | ((p: Page | null) => Page | null)) => void }) {
  const { dash: dashSlug } = useParams()
  const dashboard = useDashboards((s) => s.dashboards?.find((d) => d.slug === dashSlug))!
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [panel, setPanel] = useState<'widget' | 'manage' | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [addOpen, setAddOpen] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingLayout = useRef<LayoutItem[] | null>(null)

  const flush = useCallback(async () => {
    const items = pendingLayout.current
    if (!items) return
    pendingLayout.current = null
    setSaveState('saving')
    try { await api.saveLayout(page.id, items); setSaveState('saved') } catch { setSaveState('error') }
  }, [page.id])

  // Save pending layout when leaving the editor.
  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    void flush()
  }, [flush])

  const onLayoutChange = (items: LayoutItem[]) => {
    const pos = new Map(items.map((i) => [i.id, i]))
    setPage((p) => p && { ...p, widgets: p.widgets.map((w) => ({ ...w, ...pos.get(w.id), id: w.id })) })
    pendingLayout.current = items
    setSaveState('saving')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void flush(), 600)
  }

  const addWidget = async (type: WidgetType) => {
    setAddOpen(false)
    const def = widgetRegistry[type]
    const y = page.widgets.reduce((m, w) => Math.max(m, w.y + w.h), 0)
    try {
      const w = await api.createWidget({ pageId: page.id, type, x: 0, y, ...def.defaultSize, title: '', config: {} })
      setPage((p) => p && { ...p, widgets: [...p.widgets, w] })
      setSelectedId(w.id); setPanel('widget')
    } catch (e) { alert((e as Error).message) }
  }

  const selected = page.widgets.find((w) => w.id === selectedId) ?? null

  return (
    <>
      <div className="toolbar">
        <div className="dropdown">
          <button className="btn btn--primary" onClick={() => setAddOpen((o) => !o)}>＋ Widget</button>
          {addOpen && (
            <div className="dropdown__menu" onMouseLeave={() => setAddOpen(false)}>
              {widgetTypes.map((t) => (
                <button key={t} onClick={() => void addWidget(t)}>{widgetRegistry[t].icon} {widgetRegistry[t].label}</button>
              ))}
            </div>
          )}
        </div>
        <button className="btn" onClick={() => { setPanel('manage'); setSelectedId(null) }}>Pagina's & dashboards</button>
        <span className="toolbar__hint muted">Sleep om te verplaatsen, rechtsonder om te vergroten, tik om in te stellen.</span>
        <span className={`save-state save-state--${saveState}`}>
          {saveState === 'saving' ? 'Opslaan…' : saveState === 'saved' ? 'Opgeslagen' : saveState === 'error' ? 'Opslaan mislukt' : ''}
        </span>
      </div>
      <div className="editor">
        <main className="content">
          <Grid widgets={page.widgets} columns={page.columns} editing selectedId={selectedId}
            onSelect={(id) => { setSelectedId(id); setPanel('widget') }} onLayoutChange={onLayoutChange} />
          {page.widgets.length === 0 && <p className="center muted">Voeg je eerste widget toe met ＋ Widget.</p>}
        </main>
        {panel === 'widget' && selected && (
          <SettingsPanel key={selected.id} widget={selected}
            onSaved={(w: Widget) => setPage((p) => p && { ...p, widgets: p.widgets.map((x) => (x.id === w.id ? w : x)) })}
            onDeleted={(id) => { setPage((p) => p && { ...p, widgets: p.widgets.filter((x) => x.id !== id) }); setSelectedId(null); setPanel(null) }}
            onClose={() => { setSelectedId(null); setPanel(null) }} />
        )}
        {panel === 'manage' && (
          <ManagePanel dashboard={dashboard} page={page} onPageChanged={(p) => setPage(p)} onClose={() => setPanel(null)} />
        )}
      </div>
    </>
  )
}
