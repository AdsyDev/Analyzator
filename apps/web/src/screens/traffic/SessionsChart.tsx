import type { QueryContext, TrendSeries } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import { trendReason } from '../../lib/warnings'
import { comparisonChart } from '../shared/comparisonTrend'
import { Section } from '../shared/Section'

const KEY = 'ga4_sessions'

/**
 * „Sesiuni pe zi”: seria zilnică din registru, cu perioada de comparație a paginii ca linie punctată.
 * Sesiunile nu au împărțire pe dispozitiv în seria zilnică: cu filtrul de dispozitiv activ, graficul o spune.
 */
export function SessionsChart({ ctx, trends, onRetry, deviceLabel, className }: { ctx: QueryContext; trends: AsyncState<TrendSeries[]>; onRetry: () => void; deviceLabel: string | null; className?: string }) {
  const series = trends.status === 'done' ? trends.value.find((t) => t.metric_key === KEY) : undefined
  const chart = comparisonChart(series, ctx)
  return (
    <Section id="sessions-trend" title="Sesiuni pe zi" description={deviceLabel ? `${chart.description} Graficul rămâne pe toate dispozitivele.` : chart.description} className={className}>
      <TrendChart
        title="Sesiuni pe zi"
        labels={chart.labels}
        dates={chart.dates}
        series={chart.series}
        height={240}
        format="int"
        area
        loading={trends.status === 'loading'}
        error={trends.status === 'failed' ? trends.message : null}
        onRetry={onRetry}
        unavailableReason={series ? trendReason(series.status) : trends.status === 'done' ? 'Seria nu a venit de la server pentru acest interval.' : null}
      />
    </Section>
  )
}
