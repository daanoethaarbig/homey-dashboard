import { useState } from 'react'
import type { Page } from '../api/types'
import { api } from '../api/rest'
import { pageTemplates, type PageTemplate } from '../lib/pageTemplates'
import { widgetRegistry } from '../widgets/registry'

interface Props {
  dashboardId: number
  onCreated: (p: Page) => void
  onClose: () => void
}

/** Name + standard layout for a new page. */
export function NewPageDialog({ dashboardId, onCreated, onClose }: Props) {
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState(pageTemplates[0].id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) { setError('Geef de pagina een naam.'); return }
    const tpl = pageTemplates.find((x) => x.id === templateId)!
    setBusy(true); setError(null)
    try {
      const page = await api.createPage(dashboardId, trimmed, tpl.columns)
      // One at a time: keeps the order stable and the database calm.
      for (const w of tpl.widgets) {
        await api.createWidget({ pageId: page.id, type: w.type, x: w.x, y: w.y, w: w.w, h: w.h, title: w.title ?? '', config: w.config ?? {} })
      }
      onCreated(page)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <form className="modal new-page" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <h2>Nieuwe pagina</h2>
        <label className="field">
          <span>Naam</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Bijv. Woonkamer" />
        </label>
        <span className="new-page__label">Indeling</span>
        <div className="new-page__templates">
          {pageTemplates.map((tpl) => (
            <button type="button" key={tpl.id} aria-pressed={tpl.id === templateId}
              className={`template-card${tpl.id === templateId ? ' template-card--on' : ''}`}
              onClick={() => setTemplateId(tpl.id)}>
              <TemplatePreview tpl={tpl} />
              <strong>{tpl.name}</strong>
              <small className="muted">{tpl.description}</small>
            </button>
          ))}
        </div>
        {templateId !== 'empty' && (
          <p className="muted new-page__hint">Tik daarna op de widgets om apparaten, flows of sferen te kiezen.</p>
        )}
        {error && <p className="error">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Annuleren</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Aanmaken…' : 'Aanmaken'}</button>
        </div>
      </form>
    </div>
  )
}

function TemplatePreview({ tpl }: { tpl: PageTemplate }) {
  const rows = Math.max(4, ...tpl.widgets.map((w) => w.y + w.h))
  return (
    <div className="template-preview" style={{ gridTemplateColumns: `repeat(${tpl.columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
      {tpl.widgets.map((w, i) => (
        <span key={i} title={widgetRegistry[w.type].label}
          style={{ gridColumn: `${w.x + 1} / span ${w.w}`, gridRow: `${w.y + 1} / span ${w.h}` }}>
          {widgetRegistry[w.type].icon}
        </span>
      ))}
    </div>
  )
}
