import type { TrendSeries } from '../contracts'
import { formatDayMonth } from './format'

export type ChartFormat = 'int' | 'pct' | 'idx'

export interface ChartSeries {
  key: string
  name: string
  color: string
  dashed?: boolean
  /** `null` = zi fără date (gol în linie), nu zero. */
  values: Array<number | null>
}

/** Ordinea fixă a seriilor din ghidul de design (decizia CG): Azur, Ocru, Violet, Jad, Coral, Magenta. Brandul e mereu prima. */
export const SERIES_COLORS = ['var(--accent)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'] as const
export const seriesColor = (i: number): string => SERIES_COLORS[i % SERIES_COLORS.length] ?? 'var(--accent)'

/** Adaptează seriile din provider la grafic. Seriile unui răspuns au aceleași date, în aceeași ordine. */
export function toChartSeries(trends: readonly TrendSeries[]): { labels: string[]; dates: string[]; series: ChartSeries[] } {
  const first = trends.find((t) => t.points.length > 0)
  const labels = first ? first.points.map((p) => formatDayMonth(p.date)) : []
  const series = trends.map<ChartSeries>((t, i) => ({
    key: t.metric_key,
    name: t.label,
    color: seriesColor(i),
    values: t.points.map((p) => p.value),
  }))
  // Zilele punctelor, ISO: cu ele, graficul își așază evenimentele notate (decizia BB).
  const dates = first ? first.points.map((p) => p.date) : []
  return { labels, dates, series }
}
