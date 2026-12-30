import type { AiEngineTrend, ProviderResult } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import { seriesColor, type ChartSeries } from '../../lib/chartData'
import { formatDayMonth } from '../../lib/format'
import { AI_CADENCE_DAYS, AI_ENGINE_LABELS } from '../../lib/ai'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

interface Props {
  state: AsyncState<ProviderResult<AiEngineTrend[]>>
  onRetry: () => void
  className?: string
}

/** Serii separate pe engine (spec cap. 13). Colectarea e săptămânală; o colectare lipsă e gol în linie, nu zero. */
export function EngineTrend({ state, onRetry, className }: Props) {
  return (
    <Section id="engine-trend" className={className} title="Tendințe pe asistenți AI" description="Mention rate pe fiecare asistent, la fiecare colectare săptămânală. O săptămână fără răspunsuri colectate apare ca gol în linie.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă trendurile" skeletonClass="h-60">
        {(trends) => {
          const withData = trends.filter((t) => t.points.length > 0)
          const labels = (withData[0]?.points ?? []).map((p) => formatDayMonth(p.date))
          const series: ChartSeries[] = withData.map((t, i) => ({ key: t.engine, name: AI_ENGINE_LABELS[t.engine], color: seriesColor(i), values: t.points.map((p) => p.value) }))
          return <TrendChart title="Mention rate pe asistenți AI" labels={labels} dates={(withData[0]?.points ?? []).map((p) => p.date)} series={series} format="pct" cadenceDays={AI_CADENCE_DAYS} note={withData.length < trends.length ? 'Asistenții fără răspunsuri valide în perioadă nu apar în grafic.' : undefined} />
        }}
      </Resolved>
    </Section>
  )
}
