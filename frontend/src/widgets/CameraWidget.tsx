import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { frameUrl, streamUrl, useCameras } from '../store/cameras'
import type { WidgetProps } from './common'

/** True while the tab is visible. A tablet with its screen off stops streaming. */
function usePageVisible() {
  return useSyncExternalStore(
    (cb) => { document.addEventListener('visibilitychange', cb); return () => document.removeEventListener('visibilitychange', cb) },
    () => document.visibilityState === 'visible',
  )
}

export function CameraWidget({ widget, editing }: WidgetProps) {
  const { stream } = widget.config
  const info = useCameras((s) => s.info)
  const load = useCameras((s) => s.load)
  const visible = usePageVisible()
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => { void load() }, [load])

  // Close fullscreen with Escape
  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const title = widget.title || stream || 'Camera'
  const base = info?.baseUrl

  let body
  if (!info) body = <div className="camera__msg">Laden…</div>
  else if (!info.configured || !base) body = <div className="camera__msg">go2rtc is niet ingesteld (GO2RTC_URL)</div>
  else if (!stream) body = <div className="camera__msg">Kies een camera</div>
  else if (editing) body = <img className="camera__media" src={frameUrl(base, stream)} alt="" draggable={false} />
  // Only one stream per camera at a time: the tile pauses while fullscreen is open.
  else if (visible && !fullscreen) body = <iframe className="camera__media" src={streamUrl(base, stream, info.streams)} title={title} allow="autoplay; fullscreen" />
  else body = <div className="camera__msg">⏸</div>

  return (
    <div className="tile camera">
      {body}
      <div className="camera__title">{widget.config.icon ?? '📷'} {title}</div>
      {!editing && base && stream && (
        <button className="camera__hit" onClick={() => setFullscreen(true)} aria-label={`${title} groot bekijken`} />
      )}
      {fullscreen && base && stream && createPortal(
        <div className="camera-full" onClick={() => setFullscreen(false)}>
          <iframe className="camera-full__media" src={streamUrl(base, stream, info.streams)} title={title} allow="autoplay; fullscreen" />
          <button className="icon-btn camera-full__close" aria-label="Sluiten">✕</button>
          <div className="camera-full__title">{title}</div>
        </div>,
        document.body,
      )}
    </div>
  )
}
