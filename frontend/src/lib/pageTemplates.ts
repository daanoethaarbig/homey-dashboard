import type { WidgetConfig, WidgetType } from '../api/types'

export interface TemplateWidget {
  type: WidgetType
  x: number; y: number; w: number; h: number
  title?: string
  config?: WidgetConfig
}

export interface PageTemplate {
  id: string
  name: string
  description: string
  columns: number
  widgets: TemplateWidget[]
}

const t = (type: WidgetType, x: number, y: number, w: number, h: number, title = '', config: WidgetConfig = {}): TemplateWidget =>
  ({ type, x, y, w, h, title, config })

/**
 * Standard layouts offered when creating a page. Widgets that need a device, flow or mood
 * are placed empty: tap them in the editor to pick what they control.
 */
export const pageTemplates: PageTemplate[] = [
  {
    id: 'empty', name: 'Leeg', description: 'Een lege pagina, zelf indelen.', columns: 12, widgets: [],
  },
  {
    id: 'overview', name: 'Overzicht', description: 'Klok, weer, agenda, meldingen en snelknoppen.', columns: 12,
    widgets: [
      t('Clock', 0, 0, 4, 2),
      t('Weather', 0, 2, 4, 3),
      t('Calendar', 4, 0, 4, 5),
      t('Notifications', 8, 0, 4, 3),
      t('FlowButton', 8, 3, 2, 1), t('FlowButton', 10, 3, 2, 1),
      t('MoodButton', 8, 4, 2, 1), t('MoodButton', 10, 4, 2, 1),
    ],
  },
  {
    id: 'lights', name: 'Verlichting', description: 'Lampengroep, dimmers, schakelaars en sferen.', columns: 12,
    widgets: [
      t('LightGroup', 0, 0, 4, 2), t('Dimmer', 4, 0, 4, 2), t('Dimmer', 8, 0, 4, 2),
      t('Toggle', 0, 2, 3, 2), t('Toggle', 3, 2, 3, 2), t('Toggle', 6, 2, 3, 2), t('Toggle', 9, 2, 3, 2),
      t('MoodButton', 0, 4, 3, 1), t('MoodButton', 3, 4, 3, 1), t('MoodButton', 6, 4, 3, 1), t('MoodButton', 9, 4, 3, 1),
    ],
  },
  {
    id: 'climate', name: 'Klimaat & energie', description: 'Thermostaten, sensoren en verbruiksgrafieken.', columns: 12,
    widgets: [
      t('Thermostat', 0, 0, 3, 3), t('Thermostat', 3, 0, 3, 3),
      t('Sensor', 6, 0, 3, 2), t('Sensor', 9, 0, 3, 2),
      t('Energy', 6, 2, 6, 3),
      t('Energy', 0, 3, 6, 3),
    ],
  },
  {
    id: 'security', name: "Camera's & beveiliging", description: "Twee camera's, meldingen, sensoren en flows.", columns: 12,
    widgets: [
      t('Camera', 0, 0, 6, 4), t('Camera', 6, 0, 6, 4),
      t('Notifications', 0, 4, 6, 3),
      t('Sensor', 6, 4, 3, 2), t('Sensor', 9, 4, 3, 2),
      t('FlowButton', 6, 6, 3, 1), t('FlowButton', 9, 6, 3, 1),
    ],
  },
  {
    id: 'kitchen', name: 'Keuken', description: 'Klok, timer, muziek, agenda en weer.', columns: 12,
    widgets: [
      t('Clock', 0, 0, 4, 2),
      t('Timer', 0, 2, 4, 3),
      t('Media', 4, 0, 4, 4),
      t('Calendar', 8, 0, 4, 5),
      t('Weather', 4, 4, 4, 3),
      t('Toggle', 0, 5, 2, 2), t('Toggle', 2, 5, 2, 2),
    ],
  },
  {
    id: 'bedroom', name: 'Slaapkamer', description: 'Klok, wekker, licht, zonwering en muziek.', columns: 12,
    widgets: [
      t('Clock', 0, 0, 6, 2),
      t('Alarm', 6, 0, 3, 3),
      t('Weather', 9, 0, 3, 3),
      t('Dimmer', 0, 2, 6, 2),
      t('MoodButton', 6, 3, 3, 1), t('MoodButton', 9, 3, 3, 1),
      t('Cover', 0, 4, 3, 2),
      t('Media', 3, 4, 3, 3),
      t('Toggle', 6, 4, 3, 2), t('Toggle', 9, 4, 3, 2),
    ],
  },
]
