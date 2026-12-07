// Fills the dashboard with sample homes (dashboards) and pages that use the devices of tools/mock-homey.mjs.
// ./dev-up.sh --mock runs this once, on a new mock database. Run it yourself to start over:
//   node tools/mock-seed.mjs [http://localhost:5080]
// It REPLACES all dashboards, pages and widgets (display settings are left alone).
const API = (process.argv[2] ?? 'http://localhost:5080').replace(/\/$/, '')

const w = (type, x, y, wd, h, config = {}, title = '') => ({ type, x, y, w: wd, h, title, config })
const page = (name, widgets, columns = 12) => ({ name, columns, widgets })
const log = (device, capability, title, units, resolution = 'today') =>
  ({ logUri: `homey:device:${device}`, logId: `homey:device:${device}:${capability}`, logTitle: title, units, resolution })

const homes = [
  {
    name: 'Thuis', slug: 'thuis',
    pages: [
      page('Overzicht', [
        w('Clock', 0, 0, 4, 2),
        w('Weather', 0, 2, 4, 3),
        w('Calendar', 4, 0, 4, 5, { days: 3 }),
        w('Notifications', 8, 0, 4, 3, { count: 5 }),
        w('FlowButton', 8, 3, 2, 1, { flowId: 'f3' }),
        w('FlowButton', 10, 3, 2, 1, { flowId: 'f2' }),
        w('NavTile', 8, 4, 4, 1, { targetDashboard: 'vakantiehuis' }, 'Vakantiehuis'),
        w('Sensor', 0, 5, 2, 2, { deviceId: 'door-1', capability: 'alarm_contact' }),
        w('Sensor', 2, 5, 2, 2, { deviceId: 'meter-1', capability: 'measure_power' }, 'Verbruik'),
        w('Variable', 4, 5, 2, 2, { variableId: 'v3' }),
        w('Variable', 6, 5, 2, 2, { variableId: 'v1' }),
        w('HouseStatus', 8, 5, 4, 3),
      ]),
      page('Woonkamer', [
        w('LightGroup', 0, 0, 4, 2, { deviceIds: ['lamp-1', 'lamp-2', 'plug-1'] }, 'Alle lampen'),
        w('Dimmer', 4, 0, 4, 2, { deviceId: 'lamp-1' }),
        w('Dimmer', 8, 0, 4, 2, { deviceId: 'lamp-2' }),
        w('Toggle', 0, 2, 3, 2, { deviceId: 'plug-1' }),
        w('Thermostat', 3, 2, 3, 3, { deviceId: 'thermo-1' }),
        w('Cover', 6, 2, 3, 2, { deviceId: 'cover-1' }),
        w('MoodButton', 9, 2, 3, 1, { moodId: 'm1' }),
        w('MoodButton', 9, 3, 3, 1, { moodId: 'm2' }),
        w('FlowButton', 6, 4, 3, 1, { flowId: 'a1', advanced: true }),
        w('FlowButton', 9, 4, 3, 1, { flowId: 'f1' }),
      ]),
      page('Keuken', [
        w('Clock', 0, 0, 4, 2),
        w('Timer', 0, 2, 4, 3),
        w('Media', 4, 0, 4, 4, { deviceId: 'speaker-1' }),
        w('Calendar', 8, 0, 4, 5, { days: 2 }),
        w('Dimmer', 4, 4, 4, 2, { deviceId: 'lamp-3' }),
        w('Toggle', 0, 5, 2, 2, { deviceId: 'plug-2', icon: '☕' }, 'Koffie'),
        w('Sensor', 2, 5, 2, 2, { deviceId: 'climate-1', capability: 'measure_temperature' }),
        w('MoodButton', 8, 5, 4, 1, { moodId: 'm3' }),
      ]),
      page('Slaapkamer', [
        w('Clock', 0, 0, 6, 2),
        w('Alarm', 6, 0, 3, 3),
        w('Weather', 9, 0, 3, 3),
        w('Dimmer', 0, 2, 6, 2, { deviceId: 'lamp-4' }),
        w('MoodButton', 6, 3, 3, 1, { moodId: 'm4' }),
        w('FlowButton', 9, 3, 3, 1, { flowId: 'f1' }),
        w('Cover', 0, 4, 3, 2, { deviceId: 'cover-2' }),
        w('Thermostat', 3, 4, 3, 3, { deviceId: 'thermo-2' }),
        w('Toggle', 6, 4, 3, 2, { deviceId: 'lamp-5' }),
      ]),
      page('Klimaat & energie', [
        w('Thermostat', 0, 0, 3, 3, { deviceId: 'thermo-1' }),
        w('Thermostat', 3, 0, 3, 3, { deviceId: 'thermo-2' }),
        w('Sensor', 6, 0, 3, 2, { deviceId: 'meter-1', capability: 'measure_power' }),
        w('Sensor', 9, 0, 3, 2, { deviceId: 'climate-1', capability: 'measure_humidity' }),
        w('Energy', 6, 2, 6, 3, log('meter-1', 'measure_power', 'P1 meter · Vermogen', 'W')),
        w('Energy', 0, 3, 6, 3, log('thermo-2', 'measure_temperature', 'Thermostaat slaapkamer · Temperatuur', '°C')),
        w('Energy', 6, 5, 6, 3, log('plug-2', 'measure_power', 'Koffiezetapparaat · Vermogen', 'W')),
        w('Variable', 0, 6, 3, 2, { variableId: 'v2', step: 1 }),
      ]),
      page('Beveiliging', [
        w('Camera', 0, 0, 6, 4, { stream: 'voordeur' }, 'Voordeur'),
        w('Camera', 6, 0, 6, 4, { stream: 'tuin' }, 'Tuin'),
        w('Notifications', 0, 4, 6, 3),
        w('Sensor', 6, 4, 3, 2, { deviceId: 'door-1', capability: 'alarm_contact' }),
        w('Sensor', 9, 4, 3, 2, { deviceId: 'motion-1', capability: 'alarm_motion' }),
        w('Toggle', 6, 6, 3, 2, { deviceId: 'lamp-6' }),
        w('Variable', 9, 6, 3, 2, { variableId: 'v1' }),
      ]),
    ],
  },
  {
    name: 'Vakantiehuis', slug: 'vakantiehuis',
    pages: [
      page('Overzicht', [
        w('Clock', 0, 0, 4, 2),
        w('Weather', 0, 2, 4, 3),
        w('Thermostat', 4, 0, 4, 3, { deviceId: 'vh-thermo' }),
        w('Dimmer', 8, 0, 4, 2, { deviceId: 'vh-lamp-1' }),
        w('Toggle', 8, 2, 2, 2, { deviceId: 'vh-boiler', icon: '🔥' }),
        w('Sensor', 10, 2, 2, 2, { deviceId: 'vh-door', capability: 'alarm_contact' }),
        w('FlowButton', 4, 3, 4, 1, { flowId: 'a2', advanced: true }),
        w('MoodButton', 4, 4, 4, 1, { moodId: 'm5' }),
        w('Toggle', 8, 4, 2, 2, { deviceId: 'vh-shed' }),
        w('NavTile', 0, 5, 4, 1, { targetDashboard: 'thuis' }, 'Naar Thuis'),
      ]),
      page('Buiten', [
        w('Camera', 0, 0, 8, 5, { stream: 'oprit' }, 'Oprit'),
        w('Sensor', 8, 0, 4, 2, { deviceId: 'vh-door', capability: 'alarm_contact' }),
        w('Notifications', 8, 2, 4, 3),
      ]),
    ],
  },
  {
    name: 'Kantoor', slug: 'kantoor',
    pages: [
      page('Vandaag', [
        w('Clock', 0, 0, 4, 2, { showSeconds: true }),
        w('Calendar', 4, 0, 4, 5, { days: 5 }),
        w('Weather', 0, 2, 4, 3),
        w('Timer', 8, 0, 4, 3),
        w('Variable', 8, 3, 2, 2, { variableId: 'v2', step: 1 }),
        w('Variable', 10, 3, 2, 2, { variableId: 'v3' }),
      ]),
      page('Leeg', []),
    ],
  },
]

const file = {
  version: 1,
  exportedAt: new Date().toISOString(),
  dashboards: homes.map((h, i) => ({
    name: h.name, slug: h.slug, sortOrder: i,
    pages: h.pages.map((p, j) => ({ ...p, slug: p.name, sortOrder: j })), // the server turns names into slugs
  })),
}

const res = await fetch(`${API}/api/config/import`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(file),
})
if (!res.ok) {
  console.error(`Import mislukt: ${res.status} ${await res.text()}`)
  process.exit(1)
}
const pages = homes.reduce((n, h) => n + h.pages.length, 0)
console.log(`Voorbeeld geladen: ${homes.length} homes, ${pages} pagina's.`)
