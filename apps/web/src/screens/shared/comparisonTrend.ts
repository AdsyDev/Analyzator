import type { QueryContext, TrendSeries } from '../../contracts'
import { toChartSeries, type ChartSeries } from '../../lib/chartData'
import { formatRange } from '../../lib/format'
import { comparisonRange } from '../../lib/period'

export interface ComparisonChart {
  labels: string[]
  /** Zilele punctelor, ISO, pentru evenimentele notate pe grafic. */
  dates: string[]
  series: ChartSeries[]
  /** Fraza de sub titlu: perioada aleasă și, când există, perioada de comparație. */
  description: string
}

/**
 * Un indicator pe zi, cu perioada de comparație a paginii (anterioară sau anul trecut) ca linie punctată, aliniată pe
 * a n-a zi. Valorile vin de la server; aici se așază doar pe grafic. Fără comparație, rămâne o singură linie.
 */
export function comparisonChart(series: TrendSeries | undefined, ctx: QueryContext): ComparisonChart {
  const yearAgo = ctx.comparison === 'year_ago'
  const cmp = comparisonRange(ctx.period, ctx.comparison)
  const chart: { labels: string[]; dates: string[]; series: ChartSeries[] } = { labels: [], dates: [], series: [] }
  if (series) {
    const main = toChartSeries([series])
    chart.labels = main.labels
    chart.dates = main.dates
    chart.series = main.series.map((s) => ({ ...s, name: 'Perioada aleasă' }))
    if (series.comparison_points) {
      chart.series.push({ key: `${series.metric_key}:cmp`, name: yearAgo ? 'Aceeași perioadă, anul trecut' : 'Perioada anterioară', color: 'var(--text-3)', dashed: true, values: series.comparison_points.map((p) => p.value) })
    }
  }
  const hasComparison = !!series?.comparison_points?.some((p) => p.value !== null)
  const description = hasComparison
    ? `Pe zi, față de ${yearAgo ? 'aceeași perioadă de anul trecut' : 'perioada anterioară'} (${formatRange(cmp.from, cmp.to)}, linia punctată).`
    : `Pe zi, ${formatRange(ctx.period.from, ctx.period.to)}.`
  return { ...chart, description }
}
