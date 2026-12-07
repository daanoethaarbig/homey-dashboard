import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './lib/noZoom'
import App from './App.tsx'

// Old Safari (iOS 12) has no ResizeObserver, which the dashboard grid needs; only those browsers load the polyfill.
async function start() {
  if (!('ResizeObserver' in window)) {
    const { ResizeObserver } = await import('@juggle/resize-observer')
    ;(window as { ResizeObserver: unknown }).ResizeObserver = ResizeObserver
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void start()
