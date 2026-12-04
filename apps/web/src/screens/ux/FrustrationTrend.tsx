import type { ProviderResult, UxTrend } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import type { ChartSeries } from '../../lib/chartData'
import { formatDayMonth, formatRange } from '../../lib/format'
import { daysBetween } from '../../lib/period'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/**
 * „Evoluția semnelor de frustrare” (decizia AP): ponderea sesiunilor cu clickuri fără efect și cu clickuri repetate,
 * pe săptămâni. Ponderile vin calculate de server din totalurile săptămânii; aici nu se calculează nimic.
 * O săptămână fără colectare rămâne gol în linie, nu zero.
 */
export function FrustrationTrend({ state, onRetry, className }: { state: AsyncState<ProviderResult<UxTrend>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="ux-trend" title="Evoluția semnelor de frustrare" description="Ponderea sesiunilor cu clickuri repetate și cu clickuri fără efect, pe săptămâni." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă evoluția semnelor de frustrare" skeletonClass="h-64">
        {(d) => {
          if (!d.weeks.some((w) => w.collected_days > 0)) return <Empty text="Comportamentul pe site nu are zile colectate în perioada aleasă." />
          const dead = d.weeks.map((w) => w.dead_click_pct)
          const rage = d.weeks.map((w) => w.rage_click_pct)
          const has = (v: Array<number | null>) => v.some((x) => x !== null)
          if (!has(dead) && !has(rage)) return <Empty text="Numărul sesiunilor cu semne de frustrare nu a putut fi confirmat în perioada aleasă." />
          // Culoarea ține de indicator, nu de ordinea din listă: un indicator fără valori nu o mută pe a celuilalt.
          const series: ChartSeries[] = [
            { key: 'dead', name: 'Clickuri fără efect', color: 'var(--accent)', values: dead },
            { key: 'rage', name: 'Clickuri repetate', color: 'var(--text)', values: rage },
          ].filter((s) => has(s.values))
          const missing = [!has(dead) && 'clickurile fără efect', !has(rage) && 'clickurile repetate'].filter((x): x is string => !!x)
          const gaps = d.weeks.some((w) => w.collected_days === 0)
          const clipped = d.weeks.length > 1 && [d.weeks[0]!, d.weeks.at(-1)!].some((w) => daysBetween(w.week_start, w.week_end) < 6)
          return (
            <div className="flex flex-col gap-2.5">
              <TrendChart
                title="Evoluția semnelor de frustrare, pe săptămâni"
                labels={d.weeks.map((w) => formatDayMonth(w.week_start))}
                dates={d.weeks.map((w) => w.week_start)}
                dateSpanDays={7}
                step={{ column: 'Săptămână', plural: 'săptămânile', longLabels: d.weeks.map((w) => formatRange(w.week_start, w.week_end)) }}
                series={series}
                height={220}
                format="pct"
              />
              <p className="text-[12px] leading-snug text-text-2">
                Din 100 de sesiuni ale săptămânii, câte au avut semnul respectiv.
                {missing.length > 0 && ` Pentru ${missing.join(' și ')} nu avem valori confirmate în perioada aleasă.`}
                {gaps && ' Săptămânile fără colectare rămân goale, nu zero.'}
                {clipped && ' Săptămânile de la capetele perioadei pot fi incomplete.'}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-[13.5px] text-text-2">{text}</p>
}
