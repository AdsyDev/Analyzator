import type { AiCited, AiCitedSource, ProviderResult } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import { StatusChip } from '../../components/ui/Chip'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { cn } from '../../lib/cn'
import { domainTypeLabel, domainTypeOrigin } from '../../lib/domainTypes'
import { formatAbsoluteChange, formatDate, formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

interface Props {
  state: AsyncState<ProviderResult<AiCited>>
  onRetry: () => void
}

/** Câte domenii pe pagină: lista (cel mult 200 de la server) se răsfoiește pe loc. */
export const CITED_PAGE_SIZE = 10

const missing = (text: string, title?: string) => (
  <span title={title} className="text-text-3">
    {text}
  </span>
)

/** Coloanele din machetă: Domeniu, Tip, Răspunsuri, Pondere, Variație. Toate numerele vin de la server. */
const columns: Column<AiCitedSource>[] = [
  { key: 'domain', header: 'Domeniu', cardTitle: true, sortValue: (s) => s.domain, render: (s) => <span className="font-mono text-[12.5px] font-medium">{s.domain}</span> },
  {
    key: 'type',
    header: 'Tip',
    sortValue: (s) => (s.type === null ? null : domainTypeLabel(s.type)),
    exportValue: (s) => domainTypeLabel(s.type),
    render: (s) => (
      <span title={domainTypeOrigin(s.type_origin)}>
        <StatusChip tone={s.type === 'own' ? 'accent' : 'neutral'}>{domainTypeLabel(s.type)}</StatusChip>
      </span>
    ),
  },
  { key: 'count', header: 'Răspunsuri', align: 'right', sortValue: (s) => s.count, render: (s) => <span className="font-semibold tabular-nums">{formatInteger(s.count)}</span> },
  {
    key: 'share',
    header: 'Pondere',
    sortValue: (s) => s.share,
    render: (s) =>
      s.share === null ? (
        missing('Fără date')
      ) : (
        <span className="flex min-w-[8rem] items-center gap-2">
          <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft">
            <span data-testid="share-bar" className={cn('block h-full rounded-full', s.type === 'own' ? 'bg-accent' : 'bg-c1')} style={{ width: `${Math.min(100, s.share)}%` }} />
          </span>
          <span className="w-14 flex-none text-right font-mono text-[12px] tabular-nums">{formatMetricValue(s.share, 'percent')}</span>
        </span>
      ),
  },
  {
    key: 'delta',
    header: 'Variație',
    align: 'right',
    sortValue: (s) => s.delta_pp,
    render: (s) =>
      s.delta_pp === null ? (
        missing('Fără comparație', 'Perioada de comparație nu are răspunsuri valide.')
      ) : (
        <span className={cn('font-mono text-[12px] font-semibold tabular-nums', s.delta_pp > 0 ? 'text-pos-text' : s.delta_pp < 0 ? 'text-neg-text' : 'text-text-2')}>{formatAbsoluteChange(s.delta_pp, 'percent')}</span>
      ),
  },
]

export function CitedSources({ state, onRetry }: Props) {
  return (
    <Section id="cited" title="Surse citate" description="Domeniile pe care se sprijină răspunsurile AI, cu numărul de răspunsuri valide în care apar.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă sursele citate">
        {(d) =>
          d.sources.length === 0 ? (
            <EmptyState compact title="Nicio sursă citată" text="Răspunsurile valide din filtrele alese nu citează surse." />
          ) : (
            <>
              <SortableTable caption="Surse citate" columns={columns} rows={d.sources} rowKey={(s) => s.domain} pageSize={CITED_PAGE_SIZE} emptyText="Nicio sursă citată." />
              <p className="text-[12.5px] leading-snug text-text-2">
                {`Ponderea e din ${formatInteger(d.valid_answers)} ${d.valid_answers === 1 ? 'răspuns valid' : 'răspunsuri valide'}; un răspuns poate cita mai multe domenii. `}
                {d.comparison.valid_answers > 0
                  ? `Variația e diferența de pondere față de ${formatDate(d.comparison.start)} - ${formatDate(d.comparison.end)}, în puncte procentuale.`
                  : 'Perioada de comparație nu are răspunsuri valide, deci variația lipsește.'}
                {d.domains_total > d.sources.length && ` Sunt afișate primele ${formatInteger(d.sources.length)} din ${formatInteger(d.domains_total)} domenii.`}
              </p>
            </>
          )
        }
      </Resolved>
    </Section>
  )
}
