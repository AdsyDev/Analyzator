import { Link } from 'react-router-dom'
import type { ProviderResult, ShareOfSearch as Share, ShareOfSearchEntity } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { cn } from '../../lib/cn'
import { formatDate, formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

interface Props {
  state: AsyncState<ProviderResult<Share>>
  onRetry: () => void
  /** Echipa agenției vede de ce lipsește un competitor; clientul vede doar că lipsește. */
  showReasons: boolean
  /** Drumul spre lista de termeni, doar pentru cine o poate întreține. */
  termsHref: string | null
  className?: string
}

/**
 * „Cota de căutare” (decizia BA): căutările lunare după numele brandului, față de cele după numele competitorilor din set.
 * Volumele, cotele și locul vin de la server; aici se ordonează barele și se dau cuvintele. Fără termeni de brand sau
 * fără volum, blocul nu se desenează, iar pagina îl numește printre datele lipsă (decizia AG).
 */
export function ShareOfSearch({ state, onRetry, showReasons, termsHref, className }: Props) {
  return (
    <Section id="share-of-search" title="Cota de căutare" description="Căutările după brand, raportate la căutările după toate brandurile din set." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă cota de căutare" skeletonClass="h-48">
        {(d) => <Bars share={d} showReasons={showReasons} termsHref={termsHref} />}
      </Resolved>
    </Section>
  )
}

const searches = (n: number) => `${formatInteger(n)} ${n === 1 ? 'căutare' : n !== 0 && (n % 100 === 0 || n % 100 >= 20) ? 'de căutări' : 'căutări'} pe lună`

function Bars({ share: d, showReasons, termsHref }: { share: Share; showReasons: boolean; termsHref: string | null }) {
  const own = d.entities.find((e) => e.kind === 'brand')
  // Ordinea de pe ecran: de la cota cea mai mare; la egalitate rămâne ordinea din set.
  const ranked = d.entities.filter((e) => e.included).sort((a, b) => (b.share_pct ?? 0) - (a.share_pct ?? 0))
  const left = d.entities.filter((e) => !e.included)
  // Lățimea barei e doar desen: cota raportată la cea mai mare cotă din bloc.
  const widest = Math.max(...ranked.map((e) => e.share_pct ?? 0), 1)
  return (
    <div className="flex flex-col gap-3.5">
      {own && (
        <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span data-testid="sos-own" className="font-display text-[32px] font-semibold leading-none tracking-[-0.02em] tabular-nums">
            {formatMetricValue(own.share_pct, 'percent')}
          </span>
          <span className="text-[13.5px] text-text-2">{`din căutările după brandurile din set. Locul ${d.rank.position} din ${d.rank.of}.`}</span>
        </p>
      )}
      <ul aria-label="Cota de căutare pe branduri" className="flex flex-col gap-2.5">
        {ranked.map((e) => (
          <Bar key={e.id} entity={e} widest={widest} />
        ))}
      </ul>
      {left.length > 0 && (
        <ul aria-label="Branduri fără volum de căutare" className="flex flex-col gap-1 border-t border-border pt-2.5 text-[13px]">
          {left.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium">{e.name}</span>
              <span className="text-text-3">{showReasons && e.reason ? e.reason : 'Fără date'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
        <p>Indicator de direcție: arată interesul pentru brand, nu vânzările.</p>
        <p>
          {`Suma căutărilor lunare după termenii de brand ai fiecăruia${d.data_as_of ? `, la ${formatDate(d.data_as_of)}` : ''}.`}
          {left.length > 0 && ' Cota e calculată doar între brandurile cu volum de căutare.'}
          {termsHref && (
            <>
              {' '}
              <Link to={termsHref} className="font-semibold text-accent-text hover:underline">
                Editează termenii de brand
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

function Bar({ entity: e, widest }: { entity: ShareOfSearchEntity; widest: number }) {
  const own = e.kind === 'brand'
  return (
    <li className="flex flex-col gap-1" title={e.volume === null ? undefined : `${e.name}: ${searches(e.volume)}`}>
      <span className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className={cn('min-w-0 truncate', own ? 'font-semibold text-text' : 'font-medium')}>{e.name}</span>
        <span className="flex-none tabular-nums">
          <span className="font-semibold">{formatMetricValue(e.share_pct, 'percent')}</span>
          {e.volume !== null && <span className="ml-2 text-[12.5px] text-text-2">{searches(e.volume)}</span>}
        </span>
      </span>
      <span aria-hidden="true" className="block h-2.5 overflow-hidden rounded-full bg-[var(--neutral-soft)]">
        <span data-testid="sos-bar" data-own={own || undefined} className={cn('block h-full rounded-full', own ? 'bg-accent' : 'bg-c1')} style={{ width: `${Math.max(1.5, ((e.share_pct ?? 0) / widest) * 100)}%` }} />
      </span>
    </li>
  )
}
