import type { QueryContext, SocialKpi } from '../../contracts'
import { StatCard } from '../../components/StatCard'
import { changeDirection, formatInteger, formatMetricValue, formatRange, formatRelativeChange } from '../../lib/format'
import { comparisonRange } from '../../lib/period'

export function SocialKpis({ kpis, ctx }: { kpis: SocialKpi[]; ctx: QueryContext }) {
  const cmp = comparisonRange(ctx.period, ctx.comparison)
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="social-kpis">
      {kpis.map((k) => (
        <StatCard
          key={k.key}
          label={k.label}
          definition={k.definition}
          // Media pe postare se afișează cu o zecimală; restul sunt numărători.
          valueText={k.value === null ? null : k.key === 'interactions_per_post' ? formatMetricValue(k.value, 'score') : (k.key === 'net_growth' && k.value > 0 ? '+' : '') + formatInteger(k.value)}
          deltaText={k.change === null ? null : formatRelativeChange(k.change)}
          deltaDirection={k.change === null ? null : changeDirection(k.change)}
          goodWhen="up"
          status={k.status}
          note={k.note}
          compareLabel={`față de ${formatRange(cmp.from, cmp.to)}`}
        />
      ))}
    </div>
  )
}
