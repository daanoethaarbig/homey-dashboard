import type { ComponentType } from 'react'
import type { WidgetType } from '../api/types'
import type { WidgetProps } from './common'
import type { EditorProps } from './editors'
import { LightGroupWidget } from './LightGroupWidget'
import { CameraWidget } from './CameraWidget'
import {
  CalendarEditor, CameraEditor, ClockEditor, CoverEditor, DimmerEditor, EnergyEditor, FlowEditor, LightGroupEditor, MediaEditor,
  MoodEditor, NavEditor, NoEditor, NotificationsEditor, SensorEditor, SliderEditor, ThermostatEditor, ToggleEditor, VariableEditor, WeatherEditor,
} from './editors'
import { ToggleWidget } from './ToggleWidget'
import { DimmerWidget } from './DimmerWidget'
import { ThermostatWidget } from './ThermostatWidget'
import { SensorWidget } from './SensorWidget'
import { FlowButtonWidget, MoodButtonWidget, NavTileWidget } from './ActionWidgets'
import { CalendarWidget, ClockWidget, NotificationsWidget, WeatherWidget } from './InfoWidgets'
import { EnergyWidget } from './EnergyWidget'
import { CoverWidget, MediaWidget, SliderWidget, VariableWidget } from './ControlWidgets'
import { AlarmWidget, TimerWidget } from './TimerWidgets'
import { HouseStatusWidget } from './HouseStatusWidget'
import { RainWidget } from './RainWidget'
import { EnergyPriceWidget } from './EnergyPriceWidget'
import { WasteWidget } from './WasteWidget'

export interface WidgetDefinition {
  label: string
  icon: string
  component: ComponentType<WidgetProps>
  editor: ComponentType<EditorProps>
  defaultSize: { w: number; h: number }
  minSize?: { w: number; h: number }
}

/** Adding a widget type = one component, one editor, one line here (and the name in WidgetTypes.cs). */
export const widgetRegistry: Record<WidgetType, WidgetDefinition> = {
  Toggle:        { label: 'Schakelaar',  icon: '💡', component: ToggleWidget,        editor: ToggleEditor,        defaultSize: { w: 2, h: 2 } },
  Dimmer:        { label: 'Dimmer',      icon: '🔆', component: DimmerWidget,        editor: DimmerEditor,        defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 } },
  LightGroup:    { label: 'Lampengroep', icon: '💡', component: LightGroupWidget,    editor: LightGroupEditor,    defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 } },
  Thermostat:    { label: 'Thermostaat', icon: '🌡️', component: ThermostatWidget,    editor: ThermostatEditor,    defaultSize: { w: 2, h: 2 }, minSize: { w: 2, h: 2 } },
  Sensor:        { label: 'Sensor',      icon: '📟', component: SensorWidget,        editor: SensorEditor,        defaultSize: { w: 2, h: 2 } },
  Cover:         { label: 'Zonwering',   icon: '🪟', component: CoverWidget,         editor: CoverEditor,         defaultSize: { w: 2, h: 2 }, minSize: { w: 2, h: 2 } },
  Slider:        { label: 'Schuif',      icon: '🎚️', component: SliderWidget,        editor: SliderEditor,        defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 } },
  Media:         { label: 'Speaker',     icon: '🎵', component: MediaWidget,         editor: MediaEditor,         defaultSize: { w: 3, h: 3 }, minSize: { w: 2, h: 2 } },
  Variable:      { label: 'Variabele',   icon: '🔢', component: VariableWidget,      editor: VariableEditor,      defaultSize: { w: 2, h: 2 } },
  FlowButton:    { label: 'Flow-knop',   icon: '▶️', component: FlowButtonWidget,    editor: FlowEditor,          defaultSize: { w: 2, h: 1 } },
  MoodButton:    { label: 'Mood-knop',   icon: '🎨', component: MoodButtonWidget,    editor: MoodEditor,          defaultSize: { w: 2, h: 1 } },
  Camera:        { label: 'Camera',      icon: '📷', component: CameraWidget,        editor: CameraEditor,        defaultSize: { w: 4, h: 3 }, minSize: { w: 2, h: 2 } },
  Clock:         { label: 'Klok',        icon: '🕒', component: ClockWidget,         editor: ClockEditor,         defaultSize: { w: 4, h: 2 }, minSize: { w: 2, h: 1 } },
  Weather:       { label: 'Weer',        icon: '🌤️', component: WeatherWidget,       editor: WeatherEditor,       defaultSize: { w: 4, h: 3 }, minSize: { w: 2, h: 2 } },
  Calendar:      { label: 'Agenda',      icon: '📅', component: CalendarWidget,      editor: CalendarEditor,      defaultSize: { w: 4, h: 4 }, minSize: { w: 2, h: 2 } },
  Energy:        { label: 'Grafiek',     icon: '⚡', component: EnergyWidget,        editor: EnergyEditor,        defaultSize: { w: 4, h: 3 }, minSize: { w: 3, h: 2 } },
  Notifications: { label: 'Meldingen',   icon: '🔔', component: NotificationsWidget, editor: NotificationsEditor, defaultSize: { w: 4, h: 3 }, minSize: { w: 2, h: 2 } },
  Timer:         { label: 'Timer',       icon: '⏲️', component: TimerWidget,         editor: NoEditor,            defaultSize: { w: 4, h: 3 }, minSize: { w: 3, h: 2 } },
  Alarm:         { label: 'Wekker',      icon: '⏰', component: AlarmWidget,         editor: NoEditor,            defaultSize: { w: 3, h: 3 }, minSize: { w: 2, h: 2 } },
  NavTile:       { label: 'Navigatie',   icon: '➡️', component: NavTileWidget,       editor: NavEditor,           defaultSize: { w: 2, h: 1 } },
  HouseStatus:   { label: 'Huisstatus',  icon: '🏠', component: HouseStatusWidget,   editor: NoEditor,            defaultSize: { w: 4, h: 3 }, minSize: { w: 3, h: 2 } },
  Rain:          { label: 'Buienradar',  icon: '🌧', component: RainWidget,          editor: NoEditor,            defaultSize: { w: 4, h: 2 }, minSize: { w: 3, h: 2 } },
  EnergyPrice:   { label: 'Stroomprijs', icon: '💶', component: EnergyPriceWidget,   editor: NoEditor,            defaultSize: { w: 6, h: 3 }, minSize: { w: 4, h: 2 } },
  Waste:         { label: 'Afval',       icon: '🗑', component: WasteWidget,         editor: NoEditor,            defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 } },
}

export const widgetTypes = Object.keys(widgetRegistry) as WidgetType[]
