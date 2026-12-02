import { create } from 'zustand'

const KEY = 'homeydash.editorPin'

function read(): string | null {
  try { return sessionStorage.getItem(KEY) } catch { return null }
}

/** Editor PIN for this browser tab (sessionStorage: forgotten when the tab closes). */
export const useEditorPin = create<{ pin: string | null; set: (pin: string) => void; clear: () => void }>((set) => ({
  pin: read(),
  set: (pin) => {
    try { sessionStorage.setItem(KEY, pin) } catch { /* private mode */ }
    set({ pin })
  },
  clear: () => {
    try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
    set({ pin: null })
  },
}))
