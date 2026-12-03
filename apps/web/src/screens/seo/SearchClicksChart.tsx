import { useState } from 'react'
import type { QueryContext, TrendSeries } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import { toChartSeries, type ChartFormat, type ChartSeries } from '../../lib/chartData'
import { formatRange } from '../../lib/format'
import { comparisonRange } from '../../lib/period'
import { trendReason } from '../../lib/warnings'
import { Section } from '../shared/Section'

/** Indicatorii din comutator. Valorile zilnice (și rata de click a zilei) vin calculate de server, din registru. */
const INDICATORS: ReadonlyArray<{ key: string; label: string; title: string; format: ChartFormat }> = [
  { key: 'gsc_clicks', label: 'Clickuri', title: 'Clickuri din căutări', format: 'int' },
  { key: 'gsc_impressions', label: 'Afișări', title: 'Afișări în căutări', format: 'int' },
  { key: 'gsc_ctr', label: 'Rata de click', title: 'Rata de click în căutări', format: 'pct' },
]

export const SEARCH_CHART_KEYS: readonly string[] = INDICATORS.map((i) => i.key)

/**
 * „Clickuri din căutări”: evoluția pe zi, cu perioada de comparație ca linie punctată și comutator de indicator.
 * Perioada de comparație e cea a paginii (anterioară sau anul trecut), aliniată pe a n-a zi.
 */
export function SearchClicksChart({ ctx, trends, onRetry, className }: { ctx: QueryContext; trends: AsyncState<TrendSeries[]>; onRetry: () => void; className?: string }) {
  const [key, setKey] = useState(INDICATORS[0]!.key)
  const indicator = INDICATORS.find((i) => i.key === key) ?? INDICATORS[0]!
  const series = trends.status === 'done' ? trends.value.find((t) => t.metric_key === indicator.key) : undefined
  const yearAgo = ctx.comparison === 'year_ago'
  const cmp = comparisonRange(ctx.period, ctx.comparison)

  let chart: { labels: string[]; series: ChartSeries[] } = { labels: [], series: [] }
  if (series) {
    const main = toChartSeries([series])
    chart = { labels: main.labels, series: main.series.map((s) => ({ ...s, name: 'Perioada aleasă' })) }
    if (series.comparison_points) {
      chart.series.push({ key: `${series.metric_key}:cmp`, name: yearAgo ? 'Aceeași perioadă, anul trecut' : 'Perioada anterioară', color: 'var(--text-3)', dashed: true, values: series.comparison_points.map((p) => p.value) })
    }
  }
  const hasComparison = !!series?.comparison_points?.some((p) => p.value !== null)
  const description = hasComparison
    ? `Pe zi, față de ${yearAgo ? 'aceeași perioadă de anul trecut' : 'perioada anterioară'} (${formatRange(cmp.from, cmp.to)}, linia punctată).`
    : `Pe zi, ${formatRange(ctx.period.from, ctx.period.to)}.`

  return (
    <Section
      id="search-trend"
      title={indicator.title}
      description={description}
      className={className}
      action={
        <div role="group" aria-label="Indicatorul din grafic" className="flex flex-none items-center gap-0.5 rounded-full border border-border bg-surface-2 p-0.5">
          {INDICATORS.map((i) => {
            const on = i.key === indicator.key
            return (
              <button key={i.key} type="button" aria-pressed={on} onClick={() => setKey(i.key)} className={`h-7 rounded-lg px-2.5 text-[12px] font-semibold transition-colors ${on ? 'bg-accent-soft text-accent-text' : 'text-text-2 hover:text-text'}`}>
                {i.label}
              </button>
            )
          })}
        </div>
      }
    >
      <TrendChart
        title={`${indicator.title}, pe zi`}
        labels={chart.labels}
        series={chart.series}
        height={240}
        format={indicator.format}
        area
        loading={trends.status === 'loading'}
        error={trends.status === 'failed' ? trends.message : null}
        onRetry={onRetry}
        unavailableReason={series ? trendReason(series.status) : trends.status === 'done' ? 'Seria nu a venit de la server pentru acest interval.' : null}
      />
    </Section>
  )
}
