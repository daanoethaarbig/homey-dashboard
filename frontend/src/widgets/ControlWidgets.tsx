import { useEffect } from 'react'
import { api } from '../api/rest'
import type { CapValue } from '../api/types'
import { setCapability, useCapability, useDeviceInfo, useDevices } from '../store/devices'
import { Tile, formatValue, useAction, type WidgetProps } from './common'
import { SpotifyMediaWidget } from './SpotifyWidget'
import { useLiveSlider } from './useLiveSlider'

// ---------------------------------------------------------------- media (speakers)

export function MediaWidget(props: WidgetProps) {
  return props.widget.config.source === 'spotify' ? <SpotifyMediaWidget {...props} /> : <HomeyMediaWidget {...props} />
}

function HomeyMediaWidget({ widget, editing }: WidgetProps) {
  const { deviceId, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const playing = useCapability(deviceId, 'speaker_playing')
  const track = useCapability(deviceId, 'speaker_track')
  const artist = useCapability(deviceId, 'speaker_artist')
  const volume = useCapability(deviceId, 'volume_set')
  const has = (c: string) => device?.capabilities.some((x) => x.id === c) ?? false
  const { status, error, run } = useAction()
  const set = (cap: string, value: CapValue) => deviceId ? run(() => setCapability(deviceId, cap, value)) : Promise.resolve()
  const slider = useLiveSlider((v) => set('volume_set', v))
  const vol = slider.draft ?? (typeof volume === 'number' ? volume : 0)

  return (
    <Tile icon={icon ?? '🎵'} title={widget.title || device?.name || 'Speaker'} status={status} active={playing === true}
      subtitle={error ?? undefined} unavailable={device ? !device.available : false}>
      <div className="media__now">
        <b>{typeof track === 'string' && track ? track : playing ? 'Speelt af' : 'Gestopt'}</b>
        {typeof artist === 'string' && artist && <span>{artist}</span>}
      </div>
      <div className="media__buttons">
        {has('speaker_prev') && <button disabled={editing} onClick={() => set('speaker_prev', true)} aria-label="Vorige">⏮</button>}
        {has('speaker_playing') && (
          <button className="media__play" disabled={editing} onClick={() => set('speaker_playing', playing !== true)} aria-label={playing ? 'Pauze' : 'Afspelen'}>
            {playing ? '⏸' : '▶'}
          </button>
        )}
        {has('speaker_next') && <button disabled={editing} onClick={() => set('speaker_next', true)} aria-label="Volgende">⏭</button>}
        {has('volume_mute') && <MuteButton deviceId={deviceId!} editing={editing} run={run} />}
      </div>
      {has('volume_set') && (
        <input className="slider" type="range" min={0} max={1} step={0.01} value={vol} disabled={editing} aria-label="Volume"
          {...slider.handlers} />
      )}
    </Tile>
  )
}

function MuteButton({ deviceId, editing, run }: { deviceId: string; editing: boolean; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const muted = useCapability(deviceId, 'volume_mute') === true
  return <button disabled={editing} onClick={() => run(() => setCapability(deviceId, 'volume_mute', !muted))} aria-label={muted ? 'Geluid aan' : 'Dempen'}>{muted ? '🔇' : '🔊'}</button>
}

// ---------------------------------------------------------------- blinds / screens

export function CoverWidget({ widget, editing }: WidgetProps) {
  const { deviceId, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const position = useCapability(deviceId, 'windowcoverings_set')
  const state = useCapability(deviceId, 'windowcoverings_state')
  const has = (c: string) => device?.capabilities.some((x) => x.id === c) ?? false
  const { status, error, run } = useAction()
  const set = (cap: string, value: CapValue) => deviceId ? run(() => setCapability(deviceId, cap, value)) : Promise.resolve()
  const slider = useLiveSlider((v) => set('windowcoverings_set', v), 300)
  const pos = slider.draft ?? (typeof position === 'number' ? position : null)
  // windowcoverings_state: up / idle / down. Without it, buttons fall back to the position (1 = open, 0 = closed).
  const move = (dir: 'up' | 'idle' | 'down') => has('windowcoverings_state')
    ? set('windowcoverings_state', dir)
    : dir !== 'idle' && set('windowcoverings_set', dir === 'up' ? 1 : 0)

  return (
    <Tile icon={icon ?? '🪟'} title={widget.title || device?.name || 'Zonwering'} status={status}
      value={pos !== null ? `${Math.round(pos * 100)}% open` : typeof state === 'string' ? ({ up: 'Omhoog', down: 'Omlaag', idle: 'Stil' } as Record<string, string>)[state] ?? state : '–'}
      subtitle={error ?? undefined} unavailable={device ? !device.available : false}>
      <div className="stepper">
        <button disabled={editing} onClick={() => move('up')} aria-label="Omhoog">▲</button>
        {has('windowcoverings_state') && <button disabled={editing} onClick={() => move('idle')} aria-label="Stop">■</button>}
        <button disabled={editing} onClick={() => move('down')} aria-label="Omlaag">▼</button>
      </div>
      {has('windowcoverings_set') && widget.h >= 3 && (
        <input className="slider" type="range" min={0} max={1} step={0.01} value={pos ?? 0} disabled={editing} aria-label="Positie"
          {...slider.handlers} />
      )}
    </Tile>
  )
}

// ---------------------------------------------------------------- generic slider

export function SliderWidget({ widget, editing }: WidgetProps) {
  const { deviceId, capability, icon } = widget.config
  const device = useDeviceInfo(deviceId)
  const cap = device?.capabilities.find((c) => c.id === capability)
  const value = useCapability(deviceId, capability)
  const { status, error, run } = useAction()
  const slider = useLiveSlider((v) => deviceId && capability ? run(() => setCapability(deviceId, capability, v)) : Promise.resolve())
  const min = cap?.min ?? 0, max = cap?.max ?? 1, step = cap?.step ?? (max - min <= 1 ? 0.01 : 1)
  const current = slider.draft ?? (typeof value === 'number' ? value : min)

  return (
    <Tile icon={icon ?? '🎚️'} title={widget.title || device?.name || 'Schuif'} status={status}
      value={formatValue(current, cap, capability)} subtitle={error ?? cap?.title} unavailable={device ? !device.available : false}>
      <input className="slider" type="range" min={min} max={max} step={step} value={current} disabled={editing || !capability}
        aria-label={cap?.title ?? 'Waarde'}
        {...slider.handlers} />
    </Tile>
  )
}

// ---------------------------------------------------------------- Homey logic variable

export function VariableWidget({ widget, editing }: WidgetProps) {
  const { variableId, step = 1, icon } = widget.config
  const key = variableId ? `var:${variableId}` : undefined
  const value = useCapability(key, 'value')
  const variable = useDevices((s) => s.variables?.find((v) => v.id === variableId))
  const loadVariables = useDevices((s) => s.loadVariables)
  const loaded = useDevices((s) => s.variables !== null)
  useEffect(() => { if (!loaded) loadVariables().catch(() => {}) }, [loaded, loadVariables])
  const { status, error, run } = useAction()
  const title = widget.title || variable?.name || 'Variabele'

  const set = (v: CapValue) => variableId && run(async () => {
    const prev = useDevices.getState().values[key!]?.value ?? null
    useDevices.getState().setLocal(key!, 'value', v)
    try { await api.setVariable(variableId, v) } catch (e) { useDevices.getState().setLocal(key!, 'value', prev); throw e }
  })

  if (typeof value === 'boolean') {
    return <Tile icon={icon ?? (value ? '✅' : '⬜')} title={title} active={value} status={status}
      value={<span className={`switch ${value ? 'switch--on' : ''}`}><span /></span>}
      subtitle={error ?? (value ? 'Aan' : 'Uit')} onClick={editing ? undefined : () => set(!value)} />
  }
  if (typeof value === 'number') {
    return (
      <Tile icon={icon ?? '🔢'} title={title} status={status} subtitle={error ?? undefined}
        value={value.toLocaleString('nl-NL', { maximumFractionDigits: 2 })}>
        <div className="stepper">
          <button disabled={editing} onClick={() => set(value - step)} aria-label="Lager">−</button>
          <button disabled={editing} onClick={() => set(value + step)} aria-label="Hoger">+</button>
        </div>
      </Tile>
    )
  }
  return (
    <Tile icon={icon ?? '🔤'} title={title} status={status} subtitle={error ?? (variableId ? 'Tik om te wijzigen' : 'Kies een variabele')}
      value={typeof value === 'string' && value ? value : '–'}
      onClick={editing || !variableId ? undefined : () => {
        const next = prompt(title, typeof value === 'string' ? value : '')
        if (next !== null) void set(next)
      }} />
  )
}
