import type { ChartSeries, InsightPoint, WidgetConfig } from '../api/types'

export const MAX_SERIES = 4
export const SERIES_COLORS = ['#f5b942', '#4aa3ff', '#3ecf8e', '#e879f9']

/** The lines of a Grafiek widget. Older widgets store one log in logUri/logId: that becomes the only line. */
export function seriesOf(config: WidgetConfig): ChartSeries[] {
  if (config.series?.length) return config.series
  if (config.logUri && config.logId) {
    return [{ logUri: config.logUri, logId: config.logId, title: config.logTitle ?? config.logId, units: config.units }]
  }
  return []
}

/** Left axis = first unit, right axis = second; more than two units cannot be shown. */
export function axesFor(series: ChartSeries[]): { left: string | null; right: string | null } | { error: string } {
  const units = [...new Set(series.map((s) => s.units).filter((u): u is string => !!u))]
  if (units.length > 2) return { error: 'Maximaal twee eenheden per grafiek' }
  return { left: units[0] ?? null, right: units[1] ?? null }
}

/**
 * The numeric points per line, or null while `data` does not belong to `series`
 * (right after a line was added or removed, the previous fetch is still in `data`).
 */
export function linesFor(series: ChartSeries[], data: InsightPoint[][] | undefined): { t: string; v: number }[][] | null {
  if (!data || data.length !== series.length) return null
  return data.map((l) => l.filter((p): p is { t: string; v: number } => p.v !== null))
}
