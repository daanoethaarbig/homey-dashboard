import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Dashboard, Page } from '../api/types'
import { api } from '../api/rest'
import { useDashboards } from '../store/dashboards'
import { NewPageDialog } from './NewPageDialog'

interface Props {
  dashboard: Dashboard
  page: Page
  onPageChanged: (p: Page) => void
  onClose: () => void
}

/** Dashboards, pages and JSON export/import. */
export function ManagePanel({ dashboard, page, onPageChanged, onClose }: Props) {
  const navigate = useNavigate()
  const dashboards = useDashboards((s) => s.dashboards) ?? []
  const reload = useDashboards((s) => s.load)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const act = async (fn: () => Promise<unknown>) => {
    setError(null)
    try { await fn() } catch (e) { setError((e as Error).message) }
  }

  // ----- pages -----
  const [newPageOpen, setNewPageOpen] = useState(false)
  const pageCreated = (p: Page) => act(async () => {
    setNewPageOpen(false)
    await reload()
    navigate(`/d/${dashboard.slug}/${p.slug}/edit`)
  })
  const renamePage = () => act(async () => {
    const name = prompt('Nieuwe naam', page.name)?.trim()
    if (!name || name === page.name) return
    const p = await api.updatePage(page.id, name, page.sortOrder, page.columns)
    await reload()
    onPageChanged(p)
    navigate(`/d/${dashboard.slug}/${p.slug}/edit`, { replace: true })
  })
  const setColumns = (columns: number) => act(async () => {
    onPageChanged(await api.updatePage(page.id, page.name, page.sortOrder, columns))
  })
  const movePage = (dir: -1 | 1) => act(async () => {
    const pages = [...dashboard.pages]
    const i = pages.findIndex((p) => p.id === page.id)
    const j = i + dir
    if (j < 0 || j >= pages.length) return
    ;[pages[i], pages[j]] = [pages[j], pages[i]]
    // Renumber all pages so the order is unambiguous.
    for (const [idx, p] of pages.entries()) {
      if (p.sortOrder === idx) continue
      const full = p.id === page.id ? page : await api.page(p.id)
      await api.updatePage(p.id, p.name, idx, full.columns)
    }
    await reload()
  })
  const deletePage = () => act(async () => {
    if (!confirm(`Pagina "${page.name}" en alle widgets erop verwijderen?`)) return
    await api.deletePage(page.id)
    await reload()
    navigate(`/d/${dashboard.slug}`)
  })

  // ----- dashboards -----
  const addDashboard = () => act(async () => {
    const name = prompt('Naam van het nieuwe dashboard?')?.trim()
    if (!name) return
    const d = await api.createDashboard(name)
    await reload()
    navigate(`/d/${d.slug}/${d.pages[0].slug}/edit`)
  })
  const renameDashboard = () => act(async () => {
    const name = prompt('Nieuwe naam', dashboard.name)?.trim()
    if (!name || name === dashboard.name) return
    const d = await api.updateDashboard(dashboard.id, name, dashboard.sortOrder)
    await reload()
    navigate(`/d/${d.slug}/${page.slug}/edit`, { replace: true })
  })
  const deleteDashboard = () => act(async () => {
    if (dashboards.length <= 1) { setError('Het laatste dashboard kun je niet verwijderen.'); return }
    if (!confirm(`Dashboard "${dashboard.name}" met alle pagina's verwijderen?`)) return
    await api.deleteDashboard(dashboard.id)
    await reload()
    navigate('/d')
  })

  // ----- export / import -----
  const importFile = (file: File) => act(async () => {
    const json = JSON.parse(await file.text())
    if (!confirm('Dit vervangt ALLE dashboards, pagina\'s en widgets door de inhoud van het bestand. Doorgaan?')) return
    await api.importConfig(json)
    await reload()
    navigate('/d')
  })

  return (
    <aside className="panel">
      <header className="panel__head">
        <h2>Beheer</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Sluiten">✕</button>
      </header>
      <div className="panel__body">
        <section>
          <h3>Pagina: {page.name}</h3>
          <div className="btn-row">
            <button className="btn" onClick={renamePage}>Hernoemen</button>
            <button className="btn" onClick={() => movePage(-1)} aria-label="Naar links">◀</button>
            <button className="btn" onClick={() => movePage(1)} aria-label="Naar rechts">▶</button>
            <button className="btn btn--danger" onClick={deletePage} disabled={dashboard.pages.length <= 1}>Verwijderen</button>
          </div>
          <label className="field">
            <span>Kolommen</span>
            <select value={page.columns} onChange={(e) => setColumns(Number(e.target.value))}>
              {[4, 6, 8, 10, 12, 16, 24].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="btn" onClick={() => setNewPageOpen(true)}>＋ Nieuwe pagina</button>
          {newPageOpen && (
            <NewPageDialog dashboardId={dashboard.id} onCreated={(p) => void pageCreated(p)} onClose={() => setNewPageOpen(false)} />
          )}
        </section>

        <section>
          <h3>Dashboard: {dashboard.name}</h3>
          <div className="btn-row">
            <button className="btn" onClick={renameDashboard}>Hernoemen</button>
            <button className="btn btn--danger" onClick={deleteDashboard}>Verwijderen</button>
          </div>
          <button className="btn" onClick={addDashboard}>＋ Nieuw dashboard</button>
        </section>

        <section>
          <h3>Back-up</h3>
          <div className="btn-row">
            <button className="btn" onClick={() => api.downloadExport().catch((e: Error) => setError(e.message))}>Exporteren (JSON)</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>Importeren…</button>
          </div>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f) }} />
        </section>
        {error && <p className="error">{error}</p>}
      </div>
    </aside>
  )
}
