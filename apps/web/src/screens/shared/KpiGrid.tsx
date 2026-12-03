import type { MetricDefinition, MetricsBundle, TrendSeries } from '../../contracts'
import { KpiCard } from '../../components/KpiCard'
import type { AsyncState } from '../../data/useAsync'
import { formatRange } from '../../lib/format'
import { sparkPoints } from './sparks'
import { MISSING_DEFINITION, UNREGISTERED_TITLE, unregisteredReason, type KpiSlot } from './slots'
import type { EvidenceTarget } from './EvidenceHost'

interface Props {
  /** Cardurile paginii (cheia metricii și eticheta de rezervă din spec). */
  slots: readonly KpiSlot[]
  /** Numele paginii, în EvidenceDrawer („Overview", „AI Visibility"). */
  page: string
  metrics: AsyncState<MetricsBundle>
  definitions: Map<string, MetricDefinition>
  /** Registrul a răspuns (`useDefinitions().loaded`): o cheie fără definiție e atunci „Indicator nedefinit”. */
  registryLoaded: boolean
  trends: AsyncState<TrendSeries[]>
  onRetry: () => void
  onOpen: (target: EvidenceTarget) => void
  /** Clasele grilei; `contents` pune cardurile direct în grila apelantului (de ex. lângă carduri care nu sunt metrici). */
  className?: string
}

/** Cele 6 KpiCards. Fiecare slot își păstrează starea: lipsa unei definiții sau a unei serii nu blochează cardul. */
export function KpiGrid({ slots, page, metrics, definitions, registryLoaded, trends, onRetry, onOpen, className = 'grid grid-cols-1 gap-2.5 sm:gap-4 md:grid-cols-2 xl:grid-cols-3' }: Props) {
  const items = metrics.status === 'done' ? metrics.value.items : []
  return (
    <div className={className} data-testid="kpi-grid">
      {slots.map((slot) => {
        const item = items.find((i) => i.metric_key === slot.key) ?? null
        const def = definitions.get(slot.key) ?? null
        const label = def?.label ?? slot.label
        const cmp = item?.evidence_query.comparison_period
        const unregistered = def === null && item?.status === 'not_connected'
        return (
          <KpiCard
            key={slot.key}
            label={label}
            definition={def?.formula ?? MISSING_DEFINITION}
            help={def?.help ?? null}
            tech={def?.tech_label ?? null}
            metric={item}
            loading={metrics.status === 'loading'}
            error={metrics.status === 'failed' ? metrics.message : null}
            spark={sparkPoints(trends, slot.key)}
            direction={def?.direction ?? 'neutral'}
            qualifier={def?.aggregation_label ?? null}
            compareLabel={cmp ? `față de ${formatRange(cmp.start, cmp.end)}` : undefined}
            emptyReason={unregistered ? unregisteredReason(slot) : null}
            emptyTitle={unregistered && registryLoaded ? UNREGISTERED_TITLE : null}
            onOpen={() => item && onOpen({ page, label, query: item.evidence_query, item, definition: def })}
            onRetry={onRetry}
          />
        )
      })}
    </div>
  )
}
