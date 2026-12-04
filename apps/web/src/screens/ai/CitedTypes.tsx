import { Link } from 'react-router-dom'
import type { AiCited, ProviderResult } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import type { AsyncState } from '../../data/useAsync'
import { citedTypesPresent, DOMAIN_TYPE_LABELS } from '../../lib/domainTypes'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { ShareRing } from '../shared/ShareRing'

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
        {(d) => (d.citations_total === 0 ? <EmptyState compact title="Nicio sursă citată" text="Răspunsurile valide din filtrele alese nu citează surse." /> : <Ring cited={d} classifyHref={classifyHref} />)}
      </Resolved>
    </Section>
  )
}

function Ring({ cited, classifyHref }: { cited: AiCited; classifyHref: string | null }) {
  const present = citedTypesPresent(cited.types)
  const unclassified = cited.types.find((t) => t.type === 'unclassified')
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <ShareRing
          arcTestId="type-arc"
          label={`${formatInteger(cited.domains_total)} domenii citate, pe tipuri de surse`}
          center={{ value: formatInteger(cited.domains_total), label: cited.domains_total === 1 ? 'domeniu citat' : 'domenii citate' }}
          parts={present.map((t) => ({ key: t.type, label: DOMAIN_TYPE_LABELS[t.type].many, share: t.share ?? 0, color: DOMAIN_TYPE_LABELS[t.type].color, title: `${DOMAIN_TYPE_LABELS[t.type].many}: ${formatMetricValue(t.share, 'percent') ?? 'fără date'}` }))}
        />
        <ul aria-label="Citări pe tipuri de surse" className="flex min-w-[13rem] flex-1 flex-col gap-1.5 text-[13px]">
          {present.map((t) => (
            <li key={t.type} className="flex items-center gap-2" title={`${formatInteger(t.citations)} ${t.citations === 1 ? 'citare' : 'citări'}, din ${formatInteger(t.domains)} ${t.domains === 1 ? 'domeniu' : 'domenii'}`}>
              <span aria-hidden="true" className="size-2.5 flex-none rounded-full" style={{ background: DOMAIN_TYPE_LABELS[t.type].color }} />
              <span className="flex-1">{DOMAIN_TYPE_LABELS[t.type].many}</span>
              <span className="font-semibold tabular-nums">{formatMetricValue(t.share, 'percent') ?? <span className="font-normal text-text-3">Fără date</span>}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[12.5px] leading-snug text-text-2">
        {`Ponderea din ${formatInteger(cited.citations_total)} ${cited.citations_total === 1 ? 'citare' : 'de citări'} în răspunsurile valide ale perioadei.`}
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
