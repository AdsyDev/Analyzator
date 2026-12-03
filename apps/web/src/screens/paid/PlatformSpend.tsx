import type { PaidBreakdown, ProviderResult } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatCurrency, formatInteger, formatMetricValue } from '../../lib/format'
import { BarList } from '../shared/BarList'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { PLATFORM } from './PaidTable'

const empty = (text: string) => <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-[13.5px] text-text-2">{text}</p>

/**
 * „Cheltuială pe platformă” (decizia AR): costul perioadei pe fiecare platformă și ponderea ei din total. Sumele și
 * ponderile vin de la server; monede diferite nu se adună, deci atunci rămâne doar costul fiecărei platforme.
 *
 * Bare, nu inel: sunt cel mult trei platforme, iar lungimea barei se compară mai ușor decât un arc. Valoarea și ponderea
 * sunt scrise lângă fiecare bară.
 */
export function PlatformSpend({ state, onRetry, className }: { state: AsyncState<ProviderResult<PaidBreakdown>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="paid-platforms" className={className} title="Cheltuială pe platformă" description="Cum se împarte costul perioadei între platforme.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă costul pe platformă" skeletonClass="h-40">
        {(d) => {
          if (d.platforms.length === 0) return empty('Niciun rând importat pentru filtrele și perioada alese.')
          if (d.mixed_currency) {
            return (
              <div className="flex flex-col gap-2.5">
                <ul aria-label="Cost pe platformă" className="flex flex-col divide-y divide-border rounded-xl border border-border">
                  {d.platforms.map((p) => (
                    <li key={p.platform} data-testid="platform-spend" className="flex items-baseline justify-between gap-3 px-3.5 py-2 text-[13px]">
                      <span>{PLATFORM[p.platform]}</span>
                      <span className="tabular-nums">{p.spend === null || p.currency === null ? <span className="text-text-3">Fără total</span> : formatCurrency(p.spend, p.currency, 2)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[12px] leading-snug text-text-2">Costurile din perioadă sunt în monede diferite. Nu le adunăm și nu le convertim, deci nu există un total și nici ponderi.</p>
              </div>
            )
          }
          const currency = d.currency ?? ''
          const withCost = d.platforms.filter((p) => p.spend !== null)
          if (withCost.length === 0 || d.total_spend === null) return empty('Platformele nu au raportat niciun cost în perioada aleasă.')
          const without = d.platforms.filter((p) => p.spend === null)
          return (
            <div className="flex flex-col gap-2.5">
              <BarList
                label="Cost pe platformă"
                testId="platform-spend"
                items={withCost.map((p) => ({ key: p.platform, label: PLATFORM[p.platform], value: p.spend ?? 0, detail: p.share_pct === null ? null : formatMetricValue(p.share_pct, 'percent') }))}
                format={(v) => formatCurrency(v, currency, 2) ?? ''}
              />
              <p className="text-[12px] leading-snug text-text-2">
                Total: <span className="font-semibold tabular-nums text-text">{formatCurrency(d.total_spend, currency, 2)}</span>, din {d.total_campaigns === 1 ? 'o campanie' : `${formatInteger(d.total_campaigns)} campanii`}.
                {d.platforms.length === 1 && ' O singură platformă are date în perioada și filtrele alese.'}
                {without.length > 0 && ` Fără cost raportat: ${without.map((p) => PLATFORM[p.platform]).join(', ')}.`}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
