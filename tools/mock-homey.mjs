// Fake Homey Web API for local testing without a real Homey. Used by ./dev-up.sh --mock.
// Port: MOCK_PORT (default 4860). Requires "Authorization: Bearer test-key".
// Extra: POST /test/door toggles the front door sensor, POST /test/doorbell rings the doorbell (camera pop-up rule).
import http from 'node:http'

const PORT = Number(process.env.MOCK_PORT ?? 4860)

const cap = (id, title, type, value, extra = {}) => ({ id, title, type, value, getable: true, setable: false, ...extra })
const devices = {
  'lamp-1': { id: 'lamp-1', name: 'Woonkamer lamp', class: 'light', zone: 'z1', available: true, capabilitiesObj: {
    onoff: cap('onoff', 'Aan/uit', 'boolean', false, { setable: true }),
    dim: cap('dim', 'Dimniveau', 'number', 0.5, { setable: true, min: 0, max: 1, step: 0.01 }) } },
  'lamp-2': { id: 'lamp-2', name: 'Eettafel lamp', class: 'light', zone: 'z1', available: true, capabilitiesObj: {
    onoff: cap('onoff', 'Aan/uit', 'boolean', true, { setable: true }),
    dim: cap('dim', 'Dimniveau', 'number', 0.9, { setable: true, min: 0, max: 1, step: 0.01 }) } },
  'plug-1': { id: 'plug-1', name: 'Staande lamp (stekker)', class: 'socket', zone: 'z1', available: true, capabilitiesObj: {
    onoff: cap('onoff', 'Aan/uit', 'boolean', true, { setable: true }) } },
  'thermo-1': { id: 'thermo-1', name: 'Thermostaat', class: 'thermostat', zone: 'z1', available: true, capabilitiesObj: {
    target_temperature: cap('target_temperature', 'Doeltemperatuur', 'number', 20, { setable: true, min: 5, max: 30, step: 0.5, units: '°C' }),
    measure_temperature: cap('measure_temperature', 'Temperatuur', 'number', 19.4, { units: '°C', decimals: 1 }) } },
  'door-1': { id: 'door-1', name: 'Voordeur', class: 'sensor', zone: 'z2', available: true, capabilitiesObj: {
    alarm_contact: cap('alarm_contact', 'Contact', 'boolean', false) } },
  'meter-1': { id: 'meter-1', name: 'P1 meter', class: 'sensor', zone: 'z2', available: true, capabilitiesObj: {
    measure_power: cap('measure_power', 'Vermogen', 'number', 412, { units: 'W', decimals: 0 }) } },
  'speaker-1': { id: 'speaker-1', name: 'Keuken speaker', class: 'speaker', zone: 'z1', available: true, capabilitiesObj: {
    speaker_playing: cap('speaker_playing', 'Speelt', 'boolean', false, { setable: true }),
    speaker_prev: cap('speaker_prev', 'Vorige', 'boolean', false, { setable: true }),
    speaker_next: cap('speaker_next', 'Volgende', 'boolean', false, { setable: true }),
    speaker_track: cap('speaker_track', 'Nummer', 'string', 'Bohemian Rhapsody'),
    speaker_artist: cap('speaker_artist', 'Artiest', 'string', 'Queen'),
    volume_set: cap('volume_set', 'Volume', 'number', 0.3, { setable: true, min: 0, max: 1, step: 0.01 }),
    volume_mute: cap('volume_mute', 'Dempen', 'boolean', false, { setable: true }) } },
  'cover-1': { id: 'cover-1', name: 'Screens', class: 'windowcoverings', zone: 'z1', available: true, capabilitiesObj: {
    windowcoverings_state: cap('windowcoverings_state', 'Status', 'enum', 'idle', { setable: true }),
    windowcoverings_set: cap('windowcoverings_set', 'Positie', 'number', 1, { setable: true, min: 0, max: 1, step: 0.01 }) } },
  'bell-1': { id: 'bell-1', name: 'Deurbel', class: 'doorbell', zone: 'z2', available: true, capabilitiesObj: {
    alarm_generic: cap('alarm_generic', 'Aangebeld', 'boolean', false) } },
}
const variables = {
  v1: { id: 'v1', name: 'Vakantiemodus', type: 'boolean', value: false },
  v2: { id: 'v2', name: 'Thuiswerkdagen', type: 'number', value: 3 },
  v3: { id: 'v3', name: 'Status', type: 'string', value: 'Thuis' },
}
const insightLogs = {
  'homey:device:meter-1:measure_power': { id: 'homey:device:meter-1:measure_power', uri: 'homey:device:meter-1', title: 'Vermogen', ownerName: 'P1 meter', units: 'W', decimals: 0, type: 'number' },
  'homey:device:thermo-1:measure_temperature': { id: 'measure_temperature', uri: 'homey:device:thermo-1', title: 'Temperatuur', ownerName: 'Thermostaat', units: '°C', decimals: 1, type: 'number' },
  'homey:device:door-1:alarm_contact': { id: 'alarm_contact', uri: 'homey:device:door-1', title: 'Contact', ownerName: 'Voordeur', type: 'boolean' },
}
const notifications = {
  n1: { id: 'n1', excerpt: 'De **wasmachine** is klaar', dateCreated: new Date(Date.now() - 12 * 60_000).toISOString(), ownerName: 'Flow' },
  n2: { id: 'n2', excerpt: 'Batterij van **Voordeur** is bijna leeg', dateCreated: new Date(Date.now() - 5 * 3600_000).toISOString(), ownerName: 'Homey' },
}
const zones = { z1: { id: 'z1', name: 'Woonkamer' }, z2: { id: 'z2', name: 'Hal' } }
const flows = { f1: { id: 'f1', name: 'Goedenacht', enabled: true, triggerable: true } }
const advflows = { a1: { id: 'a1', name: 'Film kijken', enabled: true, triggerable: true } }
const moods = { m1: { id: 'm1', name: 'Gezellig', zone: 'z1' } }

// Simulate a changing power meter
setInterval(() => { devices['meter-1'].capabilitiesObj.measure_power.value = 300 + Math.round(Math.random() * 300) }, 3000)

const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)) }

http.createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer test-key') return send(res, 401, { error: 'Missing or invalid token' })
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const url = req.url.split('?')[0]
    console.log(req.method, url, body)
    let m
    if (req.method === 'GET' && url === '/api/manager/devices/device') return send(res, 200, devices)
    if (req.method === 'GET' && url === '/api/manager/zones/zone') return send(res, 200, zones)
    if (req.method === 'GET' && url === '/api/manager/flow/flow') return send(res, 200, flows)
    if (req.method === 'GET' && url === '/api/manager/flow/advancedflow') return send(res, 200, advflows)
    if (req.method === 'GET' && url === '/api/manager/moods/mood') return send(res, 200, moods)
    if (req.method === 'GET' && url === '/api/manager/insights/log') return send(res, 200, insightLogs)
    if (req.method === 'GET' && (m = url.match(/^\/api\/manager\/insights\/log\/([^/]+)\/([^/]+)\/entry$/))) {
      const n = 96, now = Date.now(), step = 15 * 60_000
      const base = m[2] === 'measure_temperature' ? 19 : 350
      const amp = m[2] === 'measure_temperature' ? 2 : 250
      return send(res, 200, { values: Array.from({ length: n }, (_, i) => ({
        t: new Date(now - (n - 1 - i) * step).toISOString(),
        v: Math.round((base + amp * Math.sin(i / 9) + Math.random() * amp * 0.3) * 10) / 10 })) })
    }
    if (req.method === 'GET' && url === '/api/manager/notifications/notification') return send(res, 200, notifications)
    if (req.method === 'GET' && url === '/api/manager/logic/variable') return send(res, 200, variables)
    if (req.method === 'PUT' && (m = url.match(/^\/api\/manager\/logic\/variable\/([^/]+)$/))) {
      const v = variables[m[1]]; if (!v) return send(res, 404, { error: 'not found' })
      const b = JSON.parse(body); v.value = b.variable ? b.variable.value : b.value
      return send(res, 200, v)
    }
    if (req.method === 'PUT' && (m = url.match(/^\/api\/manager\/devices\/device\/([^/]+)\/capability\/([^/]+)$/))) {
      const c = devices[m[1]]?.capabilitiesObj[m[2]]
      if (!c) return send(res, 404, { error: 'not found' })
      c.value = JSON.parse(body).value
      if (m[2] === 'dim') devices[m[1]].capabilitiesObj.onoff.value = c.value > 0 // side effect like real lights
      return send(res, 200, {})
    }
    if (req.method === 'POST' && (m = url.match(/^\/api\/manager\/flow\/(flow|advancedflow)\/([^/]+)\/trigger$/))) return send(res, 200, {})
    if (req.method === 'POST' && (m = url.match(/^\/api\/manager\/moods\/mood\/([^/]+)\/set$/))) return send(res, 200, {})
    // test hook: flip the door from "outside" (like a real sensor event)
    if (req.method === 'POST' && url === '/test/doorbell') { const c = devices['bell-1'].capabilitiesObj.alarm_generic; c.value = true; setTimeout(() => (c.value = false), 8000); return send(res, 200, {}) }
    if (req.method === 'POST' && url === '/test/door') { const c = devices['door-1'].capabilitiesObj.alarm_contact; c.value = !c.value; return send(res, 200, { open: c.value }) }
    send(res, 404, { error: 'not found' })
  })
}).listen(PORT, () => console.log(`mock homey on :${PORT}`))

// ---------------------------------------------------------------------------------------------
// Fake go2rtc (MOCK_GO2RTC_PORT, default 1985): stream list, snapshot and a moving "live" page.
const GO2RTC_PORT = Number(process.env.MOCK_GO2RTC_PORT ?? 1985)
const streams = { voordeur: {}, tuin: {}, oprit: {} }
const hue = (name) => [...name].reduce((h, c) => h + c.charCodeAt(0) * 37, 0) % 360
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const src = url.searchParams.get('src') ?? ''
  if (url.pathname === '/api/streams') return send(res, 200, streams)
  // Test calendar (iCal) for the agenda widget: http://localhost:<go2rtc-port>/test.ics
  if (url.pathname === '/test.ics') {
    const d = (offsetDays, h, m = 0) => { const x = new Date(); x.setDate(x.getDate() + offsetDays); x.setHours(h, m, 0, 0); return x.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '') }
    const day = (offsetDays) => { const x = new Date(); x.setDate(x.getDate() + offsetDays); return x.toISOString().slice(0, 10).replace(/-/g, '') }
    const ev = (uid, s, e, title, extra = '') => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTAMP:${d(0, 0)}\r\n${s}\r\n${e}\r\nSUMMARY:${title}\r\n${extra}END:VEVENT\r\n`
    res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' })
    return res.end('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//mock//NL\r\n'
      + ev('e1', `DTSTART:${d(0, 23, 30)}`, `DTEND:${d(0, 23, 59)}`, 'Vuilnis buiten zetten')
      + ev('e2', `DTSTART;VALUE=DATE:${day(1)}`, `DTEND;VALUE=DATE:${day(2)}`, 'Verjaardag oma')
      + ev('e3', `DTSTART:${d(2, 9)}`, `DTEND:${d(2, 10)}`, 'Tandarts', 'LOCATION:Dorpsstraat 1\r\n')
      + 'END:VCALENDAR\r\n')
  }
  if (url.pathname === '/api/frame.jpeg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
    return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="hsl(${hue(src)},40%,25%)"/><text x="320" y="190" font-size="40" fill="#fff" text-anchor="middle" font-family="sans-serif">${esc(src)} (snapshot)</text></svg>`)
  }
  if (url.pathname === '/stream.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    return res.end(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;color:#fff;font:600 28px sans-serif;
      background:linear-gradient(120deg,hsl(${hue(src)},50%,25%),hsl(${(hue(src) + 60) % 360},50%,15%));background-size:300% 300%;animation:m 4s ease infinite">
      <div style="text-align:center">🔴 ${esc(src)}<div id="t" style="font-size:18px;opacity:.8"></div></div>
      <style>@keyframes m{50%{background-position:100% 100%}}</style>
      <script>setInterval(()=>t.textContent=new Date().toLocaleTimeString(),250)</script></body></html>`)
  }
  send(res, 404, { error: 'not found' })
}).listen(GO2RTC_PORT, () => console.log(`mock go2rtc on :${GO2RTC_PORT}`))
