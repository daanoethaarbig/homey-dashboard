import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/rest'
import type { CapabilityInfo, ChartSeries, DeviceInfo, InsightLog, WidgetConfig } from '../api/types'
import { RESOLUTIONS } from './EnergyWidget'
import { axesFor, MAX_SERIES, seriesOf, SERIES_COLORS } from '../lib/series'
import { useDashboards } from '../store/dashboards'
import { frameUrl, useCameras } from '../store/cameras'
import { useDevices } from '../store/devices'
import { SpotifyMediaEditor } from './SpotifyEditor'

export interface EditorProps {
  config: WidgetConfig
  onChange: (config: WidgetConfig) => void
}

function useLoad(load: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])
  return error
}

function DevicePicker({ config, onChange, filter }: EditorProps & { filter: (d: DeviceInfo) => boolean }) {
  const loadDevices = useDevices((s) => s.loadDevices)
  const devices = useDevices((s) => s.devices)
  const error = useLoad(loadDevices)
  const list = useMemo(() => Object.values(devices).filter(filter)
    .sort((a, b) => (a.zoneName ?? '').localeCompare(b.zoneName ?? '') || a.name.localeCompare(b.name)), [devices, filter])

  // Group by zone for a long device list
  const zones = useMemo(() => {
    const m = new Map<string, DeviceInfo[]>()
    for (const d of list) m.set(d.zoneName ?? 'Zonder zone', [...(m.get(d.zoneName ?? 'Zonder zone') ?? []), d])
    return [...m.entries()]
  }, [list])

  return (
    <label className="field">
      <span>Apparaat {error && <em className="error">({error})</em>}</span>
      <select value={config.deviceId ?? ''} onChange={(e) => onChange({ ...config, deviceId: e.target.value || undefined })}>
        <option value="">— kies —</option>
        {zones.map(([zone, ds]) => (
          <optgroup key={zone} label={zone}>
            {ds.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

function CapabilityPicker({ config, onChange, filter }: EditorProps & { filter: (c: CapabilityInfo) => boolean }) {
  const device = useDevices((s) => (config.deviceId ? s.devices[config.deviceId] : undefined))
  const caps = device?.capabilities.filter(filter) ?? []
  // Pick the first suitable capability automatically when the device changes.
  useEffect(() => {
    if (device && caps.length && !caps.some((c) => c.id === config.capability)) onChange({ ...config, capability: caps[0].id })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.id])
  if (!device) return null
  return (
    <label className="field">
      <span>Eigenschap</span>
      <select value={config.capability ?? ''} onChange={(e) => onChange({ ...config, capability: e.target.value })}>
        {caps.length === 0 && <option value="">(geen geschikte eigenschappen)</option>}
        {caps.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.id})</option>)}
      </select>
    </label>
  )
}

const hasCap = (id: string) => (d: DeviceInfo) => d.capabilities.some((c) => c.id === id)
const isSetableBool = (c: CapabilityInfo) => c.setable && c.type === 'boolean'
const isReadable = (c: CapabilityInfo) => c.getable
const anyDevice = () => true
const deviceWithSetableBool = (d: DeviceInfo) => d.capabilities.some(isSetableBool)
const deviceHasDim = hasCap('dim')
const deviceHasTarget = hasCap('target_temperature')

export function ToggleEditor(p: EditorProps) {
  return <>
    <DevicePicker {...p} filter={deviceWithSetableBool} />
    <CapabilityPicker {...p} filter={isSetableBool} />
  </>
}

export function SensorEditor(p: EditorProps) {
  return <>
    <DevicePicker {...p} filter={anyDevice} />
    <CapabilityPicker {...p} filter={isReadable} />
  </>
}

export function DimmerEditor(p: EditorProps) {
  return <DevicePicker {...p} filter={deviceHasDim} />
}

export function ThermostatEditor(p: EditorProps) {
  return <DevicePicker {...p} filter={deviceHasTarget} />
}

/** Light group: tick any number of devices with on/off, grouped by zone. */
export function LightGroupEditor({ config, onChange }: EditorProps) {
  const loadDevices = useDevices((s) => s.loadDevices)
  const devices = useDevices((s) => s.devices)
  const error = useLoad(loadDevices)
  const selected = new Set(config.deviceIds ?? [])

  const zones = useMemo(() => {
    const m = new Map<string, DeviceInfo[]>()
    const lamps = Object.values(devices).filter(hasCap('onoff'))
      .sort((a, b) => (a.zoneName ?? '').localeCompare(b.zoneName ?? '') || a.name.localeCompare(b.name))
    for (const d of lamps) m.set(d.zoneName ?? 'Zonder zone', [...(m.get(d.zoneName ?? 'Zonder zone') ?? []), d])
    return [...m.entries()]
  }, [devices])

  const set = (ids: Set<string>) => onChange({ ...config, deviceIds: [...ids] })
  const toggle = (id: string) => { const s = new Set(selected); if (s.has(id)) s.delete(id); else s.add(id); set(s) }
  const toggleZone = (ds: DeviceInfo[]) => {
    const s = new Set(selected)
    const all = ds.every((d) => s.has(d.id))
    for (const d of ds) if (all) s.delete(d.id); else s.add(d.id)
    set(s)
  }

  return (
    <div className="field">
      <span>Lampen ({selected.size} gekozen) {error && <em className="error">({error})</em>}</span>
      <div className="checklist">
        {zones.map(([zone, ds]) => (
          <div key={zone} className="checklist__zone">
            <button type="button" className="checklist__zone-btn" onClick={() => toggleZone(ds)}>
              {zone} <small>{ds.every((d) => selected.has(d.id)) ? 'niets' : 'alles'}</small>
            </button>
            {ds.map((d) => (
              <label key={d.id} className="checklist__item">
                <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggle(d.id)} />
                <span>{d.name}</span>
                {d.capabilities.some((c) => c.id === 'dim') && <small className="muted">dimbaar</small>}
              </label>
            ))}
          </div>
        ))}
      </div>
      <small>Dimmen stelt alleen de dimbare lampen in; de andere lampen blijven aan. Helemaal naar 0% zet de hele groep uit.</small>
    </div>
  )
}

export function CameraEditor({ config, onChange }: EditorProps) {
  const info = useCameras((s) => s.info)
  const load = useCameras((s) => s.load)
  useEffect(() => { void load(true) }, [load]) // fresh list: you may just have added a camera in go2rtc

  if (info && !info.configured) {
    return <p className="error">go2rtc is niet ingesteld. Zet GO2RTC_URL in je .env (bijv. http://192.168.1.70:1984).</p>
  }
  const streams = info?.streams ?? []
  const unknown = config.stream && !streams.includes(config.stream)
  return (
    <label className="field">
      <span>Camera (stream in go2rtc) {info?.error && <em className="error">({info.error})</em>}</span>
      <select value={config.stream ?? ''} onChange={(e) => onChange({ ...config, stream: e.target.value || undefined })}>
        <option value="">— kies —</option>
        {streams.map((s) => <option key={s} value={s}>{s}</option>)}
        {unknown && <option value={config.stream}>{config.stream} (niet gevonden)</option>}
      </select>
      {config.stream && info?.baseUrl && (
        <img className="camera-preview" src={frameUrl(info.baseUrl, config.stream)} alt="Voorbeeld" />
      )}
    </label>
  )
}

export function FlowEditor({ config, onChange }: EditorProps) {
  const flows = useDevices((s) => s.flows)
  const loadFlows = useDevices((s) => s.loadFlows)
  const error = useLoad(loadFlows)
  const value = config.flowId ? `${config.advanced ? 'a' : 's'}:${config.flowId}` : ''
  return (
    <label className="field">
      <span>Flow {error && <em className="error">({error})</em>}</span>
      <select value={value} onChange={(e) => {
        const [kind, ...rest] = e.target.value.split(':')
        onChange({ ...config, flowId: rest.join(':') || undefined, advanced: kind === 'a' })
      }}>
        <option value="">— kies —</option>
        <optgroup label="Advanced flows">
          {flows?.filter((f) => f.advanced).map((f) =>
            <option key={f.id} value={`a:${f.id}`} disabled={!f.triggerable}>{f.name}{f.enabled ? '' : ' (uit)'}</option>)}
        </optgroup>
        <optgroup label="Standaard flows">
          {flows?.filter((f) => !f.advanced).map((f) =>
            <option key={f.id} value={`s:${f.id}`} disabled={!f.triggerable}>{f.name}{f.enabled ? '' : ' (uit)'}</option>)}
        </optgroup>
      </select>
      <small>Alleen flows met de trigger "Deze flow is gestart" kun je starten.</small>
    </label>
  )
}

export function MoodEditor({ config, onChange }: EditorProps) {
  const moods = useDevices((s) => s.moods)
  const loadMoods = useDevices((s) => s.loadMoods)
  const error = useLoad(loadMoods)
  return (
    <label className="field">
      <span>Mood {error && <em className="error">({error})</em>}</span>
      <select value={config.moodId ?? ''} onChange={(e) => onChange({ ...config, moodId: e.target.value || undefined })}>
        <option value="">— kies —</option>
        {moods?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  )
}

export function NavEditor({ config, onChange }: EditorProps) {
  const dashboards = useDashboards((s) => s.dashboards) ?? []
  const dash = dashboards.find((d) => d.slug === config.targetDashboard)
  return <>
    <label className="field">
      <span>Dashboard</span>
      <select value={config.targetDashboard ?? ''}
        onChange={(e) => onChange({ ...config, targetDashboard: e.target.value || undefined, targetPage: undefined })}>
        <option value="">— kies —</option>
        {dashboards.map((d) => <option key={d.id} value={d.slug}>{d.name}</option>)}
      </select>
    </label>
    {dash && (
      <label className="field">
        <span>Pagina</span>
        <select value={config.targetPage ?? ''} onChange={(e) => onChange({ ...config, targetPage: e.target.value || undefined })}>
          <option value="">(eerste pagina)</option>
          {dash.pages.map((p) => <option key={p.id} value={p.slug}>{p.name}</option>)}
        </select>
      </label>
    )}
  </>
}

// ---------------------------------------------------------------- Nest Hub widgets

export function ClockEditor({ config, onChange }: EditorProps) {
  return (
    <label className="field field--check">
      <input type="checkbox" checked={!!config.showSeconds} onChange={(e) => onChange({ ...config, showSeconds: e.target.checked })} />
      <span>Seconden tonen</span>
    </label>
  )
}

export function WeatherEditor() {
  return <p className="muted">De locatie stel je één keer in bij <Link to="/instellingen">Instellingen</Link>. Maak de tegel hoger of breder voor de verwachting per uur en per dag.</p>
}

export function CalendarEditor({ config, onChange }: EditorProps) {
  return <>
    <label className="field">
      <span>Aantal dagen vooruit</span>
      <input type="number" min={1} max={31} value={config.days ?? 7} onChange={(e) => onChange({ ...config, days: Math.max(1, Math.min(31, Number(e.target.value) || 7)) })} />
    </label>
    <p className="muted">Agenda's voeg je toe bij <Link to="/instellingen/google-agenda">Google Agenda</Link> of als iCal-link bij <Link to="/instellingen">Instellingen</Link>.</p>
  </>
}

export function NotificationsEditor({ config, onChange }: EditorProps) {
  return (
    <label className="field">
      <span>Aantal meldingen</span>
      <input type="number" min={1} max={30} value={config.count ?? 5} onChange={(e) => onChange({ ...config, count: Math.max(1, Math.min(30, Number(e.target.value) || 5)) })} />
    </label>
  )
}

export function EnergyEditor({ config, onChange }: EditorProps) {
  const [logs, setLogs] = useState<InsightLog[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unitError, setUnitError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => { api.insightLogs().then(setLogs).catch((e: Error) => setError(e.message)) }, [])
  const q = query.toLowerCase()
  const shown = (logs ?? []).filter((l) => !q || `${l.ownerName} ${l.title}`.toLowerCase().includes(q))
  const groups = new Map<string, InsightLog[]>()
  for (const l of shown) groups.set(l.ownerName ?? 'Overig', [...(groups.get(l.ownerName ?? 'Overig') ?? []), l])
  const series = seriesOf(config)

  /** Stores the lines in `series` (the legacy single-log fields are cleared); refuses a third unit. */
  const setSeries = (next: ChartSeries[]) => {
    const axes = axesFor(next)
    if ('error' in axes) { setUnitError(axes.error); return }
    setUnitError(null)
    onChange({ ...config, series: next, logUri: undefined, logId: undefined, logTitle: undefined, units: undefined })
  }
  const toSeries = (log: InsightLog): ChartSeries =>
    ({ logUri: log.uri, logId: log.id, title: `${log.ownerName ? log.ownerName + ' · ' : ''}${log.title}`, units: log.units ?? undefined })
  const pick = (i: number, value: string) => {
    const log = logs?.find((l) => `${l.uri}|${l.id}` === value)
    if (!log) return
    setSeries(i < series.length ? series.map((s, j) => (j === i ? toSeries(log) : s)) : [...series, toSeries(log)])
  }
  const select = (i: number, s: ChartSeries | null) => {
    const value = s ? `${s.logUri}|${s.logId}` : ''
    return (
      <select value={value} onChange={(e) => pick(i, e.target.value)}>
        <option value="">— kies —</option>
        {value && !shown.some((l) => `${l.uri}|${l.id}` === value) && <option value={value}>{s!.title}</option>}
        {[...groups.entries()].map(([owner, ls]) => (
          <optgroup key={owner} label={owner}>
            {ls.map((l) => <option key={`${l.uri}|${l.id}`} value={`${l.uri}|${l.id}`}>{l.title}{l.units ? ` (${l.units})` : ''}</option>)}
          </optgroup>
        ))}
      </select>
    )
  }

  return <>
    <label className="field">
      <span>Zoeken</span>
      <input placeholder="bijv. vermogen, energie, temperatuur" value={query} onChange={(e) => setQuery(e.target.value)} />
    </label>
    <div className="field">
      <span>Lijnen (Insights-logs, max {MAX_SERIES}) {error && <em className="error">({error})</em>}{!logs && !error && <em> (laden…)</em>}</span>
      {series.map((s, i) => (
        <div key={i} className="row-edit">
          <i className="series-dot" style={{ background: s.color ?? SERIES_COLORS[i % SERIES_COLORS.length] }} />
          {select(i, s)}
          <button className="icon-btn" aria-label="Lijn verwijderen" onClick={() => setSeries(series.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      {series.length < MAX_SERIES && (
        <div className="row-edit">
          <span className="muted">{series.length ? '+ lijn' : 'Lijn'}</span>
          {select(series.length, null)}
        </div>
      )}
      {unitError && <em className="error">{unitError}</em>}
    </div>
    <label className="field">
      <span>Periode</span>
      <select value={config.resolution ?? 'today'} onChange={(e) => onChange({ ...config, resolution: e.target.value })}>
        {RESOLUTIONS.map(([r, label]) => <option key={r} value={r}>{label}</option>)}
      </select>
    </label>
  </>
}

const deviceIsSpeaker = (d: DeviceInfo) => d.capabilities.some((c) => c.id === 'speaker_playing' || c.id === 'volume_set')
const deviceIsCover = (d: DeviceInfo) => d.capabilities.some((c) => c.id.startsWith('windowcoverings_'))
const isSetableNumber = (c: CapabilityInfo) => c.setable && c.type === 'number'
const deviceWithSetableNumber = (d: DeviceInfo) => d.capabilities.some(isSetableNumber)

export function MediaEditor(p: EditorProps) {
  const source = p.config.source ?? 'homey'
  return <>
    <label className="field">
      <span>Bron</span>
      <select value={source} onChange={(e) => p.onChange({ ...p.config, source: e.target.value === 'spotify' ? 'spotify' : undefined })}>
        <option value="homey">Speaker in Homey (bediening via Homey)</option>
        <option value="spotify">Spotify (elke Spotify Connect-speaker)</option>
      </select>
    </label>
    {source === 'spotify' ? <SpotifyMediaEditor {...p} /> : <DevicePicker {...p} filter={deviceIsSpeaker} />}
  </>
}

export function CoverEditor(p: EditorProps) {
  return <>
    <DevicePicker {...p} filter={deviceIsCover} />
    <small className="muted">Maak de tegel 3 hoog voor een positie-schuif.</small>
  </>
}

export function SliderEditor(p: EditorProps) {
  return <>
    <DevicePicker {...p} filter={deviceWithSetableNumber} />
    <CapabilityPicker {...p} filter={isSetableNumber} />
  </>
}

const VAR_TYPE: Record<string, string> = { boolean: 'ja/nee', number: 'getal', string: 'tekst' }

export function VariableEditor({ config, onChange }: EditorProps) {
  const variables = useDevices((s) => s.variables)
  const loadVariables = useDevices((s) => s.loadVariables)
  const error = useLoad(loadVariables)
  const selected = variables?.find((v) => v.id === config.variableId)
  return <>
    <label className="field">
      <span>Homey-variabele {error && <em className="error">({error})</em>}</span>
      <select value={config.variableId ?? ''} onChange={(e) => onChange({ ...config, variableId: e.target.value || undefined })}>
        <option value="">— kies —</option>
        {variables?.map((v) => <option key={v.id} value={v.id}>{v.name} ({VAR_TYPE[v.type] ?? v.type})</option>)}
      </select>
    </label>
    {selected?.type === 'number' && (
      <label className="field">
        <span>Stapgrootte</span>
        <input type="number" step="any" min={0} value={config.step ?? 1} onChange={(e) => onChange({ ...config, step: Number(e.target.value) || 1 })} />
      </label>
    )}
  </>
}

export function NoEditor() {
  return <p className="muted">Timers en wekkers bewaart dit scherm zelf (ook na herladen). Ze gaan af met geluid op dit apparaat.</p>
}
