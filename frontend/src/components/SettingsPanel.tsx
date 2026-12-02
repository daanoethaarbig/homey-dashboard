import { useState } from 'react'

/** Render with key={widget.id} so the form resets when another widget is selected. */
import type { Widget, WidgetConfig } from '../api/types'
import { api } from '../api/rest'
import { widgetRegistry } from '../widgets/registry'

interface Props {
  widget: Widget
  onSaved: (w: Widget) => void
  onDeleted: (id: number) => void
  onClose: () => void
}

export function SettingsPanel({ widget, onSaved, onDeleted, onClose }: Props) {
  const def = widgetRegistry[widget.type]
  const [title, setTitle] = useState(widget.title)
  const [config, setConfig] = useState<WidgetConfig>(widget.config)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setBusy(true); setError(null)
    try { onSaved(await api.updateWidget(widget.id, title, config)) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!confirm(`"${title || def.label}" verwijderen?`)) return
    setBusy(true)
    try { await api.deleteWidget(widget.id); onDeleted(widget.id) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const Editor = def.editor

  return (
    <aside className="panel">
      <header className="panel__head">
        <h2>{def.icon} {def.label}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Sluiten">✕</button>
      </header>
      <div className="panel__body">
        <label className="field">
          <span>Titel</span>
          <input value={title} placeholder="(automatisch)" onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </label>
        <label className="field">
          <span>Icoon (emoji)</span>
          <input value={config.icon ?? ''} placeholder={def.icon} maxLength={8}
            onChange={(e) => setConfig({ ...config, icon: e.target.value || undefined })} />
        </label>
        <Editor config={config} onChange={setConfig} />
        {error && <p className="error">{error}</p>}
      </div>
      <footer className="panel__foot">
        <button className="btn btn--danger" onClick={remove} disabled={busy}>Verwijderen</button>
        <button className="btn btn--primary" onClick={save} disabled={busy}>Opslaan</button>
      </footer>
    </aside>
  )
}
