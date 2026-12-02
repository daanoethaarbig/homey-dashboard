import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/rest'
import { useEditorPin } from '../store/editorPin'

/** Shows a PIN prompt before the editor when the backend has Editor:Pin configured. */
export function PinGate({ children, cancelTo }: { children: ReactNode; cancelTo: string }) {
  const pin = useEditorPin((s) => s.pin)
  const setPin = useEditorPin((s) => s.set)
  const clear = useEditorPin((s) => s.clear)
  const navigate = useNavigate()
  const [required, setRequired] = useState<boolean | null>(null)
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.editorInfo().then((i) => setRequired(i.pinRequired)).catch(() => setRequired(false))
  }, [])

  if (required === null) return null
  if (!required || pin) return <>{children}</>

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPin(input)
    try { await api.verifyPin() } catch { clear(); setError('Onjuiste pincode'); setInput('') }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <h2>Pincode voor de editor</h2>
        <input type="password" inputMode="numeric" autoFocus value={input} onChange={(e) => setInput(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => navigate(cancelTo)}>Annuleren</button>
          <button type="submit" className="btn btn--primary">OK</button>
        </div>
      </form>
    </div>
  )
}
