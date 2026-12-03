import type { ProviderResult, SearchSplit } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { ShareRing, type RingPart } from '../shared/ShareRing'

interface Props {
  state: AsyncState<ProviderResult<SearchSplit>>
  onRetry: () => void
  className?: string
}

const PARTS = [
  { key: 'brand', label: 'Căutări de brand', color: 'var(--accent)', help: 'Interogări care conțin un termen de brand.' },
  { key: 'generic', label: 'Căutări generice', color: 'var(--lav)', help: 'Restul interogărilor raportate: oameni care caută un subiect, nu brandul.' },
  { key: 'unspecified', label: 'Nespecificat', color: 'var(--c3)', help: 'Clickuri pe care Google nu le raportează pe interogare. Nu le împărțim între celelalte două grupe.' },
] as const

const clicksText = (n: number) => `${formatInteger(n)} ${n === 1 ? 'click' : n !== 0 && (n % 100 === 0 || n % 100 >= 20) ? 'de clickuri' : 'clickuri'}`

/**
 * „Căutări de brand și căutări generice” (decizia BA): de unde vin clickurile din căutări. Clasificarea interogărilor și
 * ponderile vin de la server. „Nespecificat” rămâne parte separată; un total necunoscut rămâne „Fără date”, nu zero.
 */
export function BrandSplit({ state, onRetry, className }: Props) {
  return (
    <Section id="brand-split" title="Căutări de brand și căutări generice" description="De unde vin clickurile: de la oameni care caută brandul sau de la oameni care caută un subiect." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă împărțirea căutărilor" skeletonClass="h-48">
        {(d) => (d.brand.share === null ? <EmptyState compact title="Niciun click pe interogările raportate" text="În perioada aleasă, interogările raportate de Google nu au adus clickuri." /> : <Split split={d} />)}
      </Resolved>
    </Section>
  )
}

function Split({ split: d }: { split: SearchSplit }) {
  const rows = PARTS.map((p) => ({ ...p, ...d[p.key] }))
  const drawn = rows.filter((r): r is typeof r & { share: number } => r.share !== null && r.share > 0)
  const parts: RingPart[] = drawn.map((r) => ({ key: r.key, label: r.label, share: r.share, color: r.color, title: `${r.label}: ${formatMetricValue(r.share, 'percent')}` }))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <ShareRing arcTestId="split-arc" label={`${formatMetricValue(d.brand.share, 'percent')} din clickuri vin din căutări de brand`} center={{ value: formatMetricValue(d.brand.share, 'percent') ?? '', label: 'de brand' }} parts={parts} />
        <ul aria-label="Clickuri pe tipuri de căutări" className="flex min-w-[13rem] flex-1 flex-col gap-2 text-[13px]">
          {rows.map((r) => (
            <li key={r.key} className="flex items-baseline gap-2" title={r.help}>
              <span aria-hidden="true" className="size-2.5 flex-none self-center rounded-full" style={{ background: r.color }} />
              <span className="flex-1">{r.label}</span>
              {r.clicks === null ? (
                <span className="text-text-3">Fără date</span>
              ) : (
                <>
                  <span className="tabular-nums text-text-2">{clicksText(r.clicks)}</span>
                  <span className="w-[4.5rem] text-right font-semibold tabular-nums">{formatMetricValue(r.share, 'percent') ?? <span className="font-normal text-text-3">Fără date</span>}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
        <p>{`O interogare e de brand dacă ${d.terms === 1 ? 'conține termenul de brand' : `conține unul dintre cei ${formatInteger(d.terms)} termeni de brand`}.`}</p>
        <p>
          {d.unspecified.clicks === null
            ? 'Totalul de clickuri al perioadei nu este disponibil, așa că ponderile sunt din clickurile interogărilor raportate.'
            : 'Google nu raportează interogările rare. Clickurile lor apar ca „Nespecificat” și nu se redistribuie.'}
        </p>
      </div>
    </div>
  )
}
