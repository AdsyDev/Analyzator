import { Link } from 'react-router-dom'
import type { AiCited, ProviderResult } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import type { AsyncState } from '../../data/useAsync'
import { citedTypesPresent, DOMAIN_TYPE_LABELS } from '../../lib/domainTypes'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

interface Props {
  state: AsyncState<ProviderResult<AiCited>>
  onRetry: () => void
  /** Drumul spre ecranul de clasificare, doar pentru cine poate clasifica; clientul nu îl primește. */
  classifyHref: string | null
  className?: string
}

/** „Cine este citat în răspunsuri” (decizia AZ): citările pe tipuri de surse. Ponderile vin de la server. */
export function CitedTypes({ state, onRetry, classifyHref, className }: Props) {
  return (
    <Section id="cited-types" title="Cine este citat în răspunsuri" description="Tipurile de surse pe care se sprijină răspunsurile AI din categorie." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă tipurile de surse citate" skeletonClass="h-48">
        {(d) => (d.citations_total === 0 ? <EmptyState compact title="Nicio sursă citată" text="Răspunsurile valide din filtrele alese nu citează surse." /> : <Bars cited={d} classifyHref={classifyHref} />)}
      </Resolved>
    </Section>
  )
}

function Bars({ cited, classifyHref }: { cited: AiCited; classifyHref: string | null }) {
  const present = citedTypesPresent(cited.types)
  const unclassified = cited.types.find((t) => t.type === 'unclassified')
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Citări pe tipuri de surse" className="flex flex-col gap-3.5 text-[14px]">
        {present.map((t) => (
          <li key={t.type} className="flex flex-col gap-1.5" title={`${formatInteger(t.citations)} ${t.citations === 1 ? 'citare' : 'citări'}, din ${formatInteger(t.domains)} ${t.domains === 1 ? 'domeniu' : 'domenii'}`}>
            <span className="flex items-baseline justify-between gap-3">
              <span className={t.type === 'own' ? 'font-semibold' : undefined}>{DOMAIN_TYPE_LABELS[t.type].many}</span>
              <span className="font-medium tabular-nums">{formatMetricValue(t.share, 'percent') ?? <span className="font-normal text-text-3">Fără date</span>}</span>
            </span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-r-[4px] bg-neutral-soft">
              <span data-testid="type-bar" data-part={t.type} className={`block h-full rounded-r-[4px] ${t.type === 'unclassified' ? 'bg-c2' : 'bg-accent'}`} style={{ width: `${t.share ?? 0}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[12.5px] leading-snug text-text-2">
        {`Ponderea din ${formatInteger(cited.citations_total)} ${cited.citations_total === 1 ? 'citare' : 'de citări'} în răspunsurile valide ale perioadei · ${formatInteger(cited.domains_total)} ${cited.domains_total === 1 ? 'domeniu citat' : 'domenii citate'}.`}
        {unclassified && unclassified.domains > 0 && ` ${unclassified.domains === 1 ? 'Un domeniu nu are' : `${formatInteger(unclassified.domains)} domenii nu au`} încă un tip.`}
        {classifyHref && unclassified && unclassified.domains > 0 && (
          <>
            {' '}
            <Link to={classifyHref} className="font-semibold text-accent-text hover:underline">
              Clasifică domeniile
            </Link>
          </>
        )}
      </p>
    </div>
  )
}
