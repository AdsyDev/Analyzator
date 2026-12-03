import { ChartBarIcon, TableIcon } from '@phosphor-icons/react'
import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { ProviderResult, RankCounts, RankDistribution as Distribution, RankWeek } from '../../contracts'
import { Button } from '../../components/ui/Button'
import type { AsyncState } from '../../data/useAsync'
import { countScale } from '../../lib/chartScale'
import { cn } from '../../lib/cn'
import { formatDate, formatDayMonth, formatInteger, formatRange } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

type Bucket = Exclude<keyof RankCounts, 'total'>

/**
 * Intervalele, de jos în sus în bară. Ordinea e a pozițiilor, deci culorile merg de la cea mai apăsată (Top 3, accentul)
 * spre fundal; „Fără poziție” e hașurată, ca lipsa poziției să nu se citească drept încă o treaptă de culoare.
 * Culorile sunt verificate pe ambele teme (vecinii se disting și fără percepția roșu-verde).
 */
const BUCKETS: ReadonlyArray<{ key: Bucket; name: string; style: CSSProperties }> = [
  { key: 'top3', name: 'Top 3', style: { background: 'var(--accent)' } },
  { key: 'top10', name: 'Pozițiile 4-10', style: { background: 'var(--text)' } },
  { key: 'top20', name: 'Pozițiile 11-20', style: { background: 'var(--s3)' } },
  { key: 'beyond', name: 'Peste 20', style: { background: 'rgba(var(--heat), 0.3)' } },
  { key: 'unranked', name: 'Fără poziție', style: { background: 'repeating-linear-gradient(135deg, var(--border-strong) 0 2px, transparent 2px 6px)', boxShadow: 'inset 0 0 0 1px var(--border-strong)' } },
  { key: 'unreadable', name: 'Poziție necitită', style: { boxShadow: 'inset 0 0 0 1px var(--text-3)' } },
]

const HEIGHT = 220
const weekLabel = (w: RankWeek) => formatRange(w.week_start, w.week_end)

/** Rezumatul unei săptămâni, pentru cititoarele de ecran. */
function summary(w: RankWeek, buckets: typeof BUCKETS): string {
  if (!w.counts) return `${weekLabel(w)}: fără colectare.`
  const c = w.counts
  return `${weekLabel(w)}: ${buckets.map((b) => `${b.name} ${formatInteger(c[b.key])}`).join(', ')}. Total ${formatInteger(c.total)}.`
}

function Chart({ data }: { data: Distribution }) {
  const [active, setActive] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const weeks = data.weeks
  const n = weeks.length
  // „Poziție necitită” apare doar dacă există: de obicei e zero în toate săptămânile.
  const buckets = BUCKETS.filter((b) => b.key !== 'unreadable' || weeks.some((w) => (w.counts?.unreadable ?? 0) > 0))
  const scale = countScale(Math.max(0, ...weeks.map((w) => w.counts?.total ?? 0)))
  const every = Math.max(1, Math.ceil(n / 6))
  const current = active === null ? null : (weeks[active] ?? null)

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight') setActive(Math.min(n - 1, (active ?? -1) + 1))
    else if (e.key === 'ArrowLeft') setActive(Math.max(0, (active ?? n) - 1))
    else if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(n - 1)
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }

  return (
    <figure className="flex w-full flex-col gap-3.5" aria-label="Distribuția pozițiilor, pe săptămâni">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
        <ul aria-label="Legendă" className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[12.5px] text-text-2">
          {buckets.map((b) => (
            <li key={b.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={b.style} />
              {b.name}
            </li>
          ))}
        </ul>
        <span className="flex-1" />
        <Button variant="ghost" aria-pressed={asTable} icon={asTable ? <ChartBarIcon size={14} aria-hidden="true" /> : <TableIcon size={14} aria-hidden="true" />} onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Vezi graficul' : 'Vezi ca tabel'}
        </Button>
      </div>

      {asTable ? (
        <div className="relative max-h-[360px] overflow-auto rounded-xl border border-border bg-surface">
          <table className="w-full border-collapse text-[13px]">
            <caption className="sr-only">Distribuția pozițiilor, pe săptămâni</caption>
            <thead>
              <tr className="sticky top-0 bg-surface-2 text-left text-[12px] text-text-2">
                <th scope="col" className="px-3 py-2 font-semibold">Săptămâna</th>
                {buckets.map((b) => (
                  <th key={b.key} scope="col" className="px-3 py-2 text-right font-semibold">{b.name}</th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.week_start} className="border-t border-border">
                  <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left font-mono text-[12px] font-normal text-text-2">{weekLabel(w)}</th>
                  {w.counts ? (
                    <>
                      {buckets.map((b) => (
                        <td key={b.key} className="px-3 py-1.5 text-right tabular-nums">{formatInteger(w.counts![b.key])}</td>
                      ))}
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{formatInteger(w.counts.total)}</td>
                    </>
                  ) : (
                    <td colSpan={buckets.length + 1} className="px-3 py-1.5 text-right text-text-3">Fără colectare</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="pl-9">
          <div
            role="group"
            tabIndex={0}
            aria-label="Distribuția pozițiilor. Folosește săgețile pentru a parcurge săptămânile."
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
            className="relative rounded-md"
            style={{ height: HEIGHT }}
          >
            {scale.ticks.map((t) => (
              <div key={t}>
                <div className="absolute inset-x-0 border-t border-grid" style={{ bottom: `${(t / scale.top) * 100}%` }} />
                <span className="absolute -left-9 w-7 translate-y-1/2 text-right font-mono text-[11px] leading-none text-text-3" style={{ bottom: `${(t / scale.top) * 100}%` }}>
                  {formatInteger(t)}
                </span>
              </div>
            ))}
            <div className="absolute inset-0 flex items-stretch">
              {weeks.map((w, i) => {
                const shown = w.counts ? buckets.filter((b) => w.counts![b.key] > 0) : []
                return (
                  <div key={w.week_start} data-testid="rank-week" onPointerEnter={() => setActive(i)} className={cn('flex min-w-0 flex-1 items-end justify-center px-px', active === i && 'bg-[var(--gap-a)]')}>
                    {w.counts ? (
                      <div className="flex h-full w-full max-w-[38px] flex-col-reverse">
                        {shown.map((b, j) => (
                          // Spațiul de 2 px dintre segmente e o bordură în culoarea suprafeței, inclusă în înălțimea segmentului.
                          <div key={b.key} data-bucket={b.key} className={cn('box-border w-full flex-none border-t-2 border-surface', j === shown.length - 1 && 'rounded-t-[4px]')} style={{ ...b.style, height: `${(w.counts![b.key] / scale.top) * 100}%`, minHeight: 3 }} />
                        ))}
                      </div>
                    ) : (
                      <div data-testid="rank-gap" className="h-full w-full max-w-[38px] rounded" style={{ background: 'repeating-linear-gradient(135deg, var(--gap-a) 0 6px, transparent 6px 12px)' }} />
                    )}
                  </div>
                )
              })}
            </div>
            {current && active !== null && (
              <div
                role="tooltip"
                className="glass-strong pointer-events-none absolute top-1 z-20 w-max max-w-[240px] rounded-xl px-3 py-2.5 text-[12.5px] leading-normal text-text"
                style={{ left: `${((active + 0.5) / n) * 100}%`, transform: active < n / 2 ? 'translateX(14px)' : 'translateX(calc(-100% - 14px))' }}
              >
                <p className="font-semibold">{weekLabel(current)}</p>
                {current.counts ? (
                  <>
                    {current.observed_on && <p className="text-text-2">Colectare din {formatDate(current.observed_on)}</p>}
                    <ul className="mt-1.5 flex flex-col gap-0.5">
                      {buckets.map((b) => (
                        <li key={b.key} className="flex items-center gap-2">
                          <span aria-hidden="true" className="size-2.5 flex-none rounded-[3px]" style={b.style} />
                          <span className="flex-1 text-text-2">{b.name}</span>
                          <span className="font-semibold tabular-nums">{formatInteger(current.counts![b.key])}</span>
                        </li>
                      ))}
                      <li className="mt-1 flex items-center gap-2 border-t border-border pt-1">
                        <span className="flex-1 text-text-2">Cuvinte urmărite</span>
                        <span className="font-semibold tabular-nums">{formatInteger(current.counts.total)}</span>
                      </li>
                    </ul>
                  </>
                ) : (
                  <p className="text-text-2">Fără colectare în această săptămână.</p>
                )}
              </div>
            )}
            <p aria-live="polite" className="sr-only">{current ? summary(current, buckets) : ''}</p>
          </div>
          <div aria-hidden="true" className="mt-1.5 flex">
            {weeks.map((w, i) => (
              <span key={w.week_start} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center font-mono text-[11px] leading-none text-text-3">
                {(n - 1 - i) % every === 0 ? formatDayMonth(w.week_start) : ''}
              </span>
            ))}
          </div>
        </div>
      )}
      {weeks.some((w) => !w.counts) && <p className="text-[12px] leading-snug text-text-2">O săptămână fără colectare apare hașurată, nu ca zero.</p>}
    </figure>
  )
}

/**
 * „Distribuția pozițiilor”: câte cuvinte urmărite sunt în fiecare interval, la ultima colectare a fiecărei săptămâni.
 * Numărătoarea vine de pe server, cu regula cardurilor „Cuvinte în Top 3” și „Cuvinte în Top 10”, pe același dispozitiv.
 */
export function RankDistribution({ state, onRetry, className }: { state: AsyncState<ProviderResult<Distribution>>; onRetry: () => void; className?: string }) {
  const device = state.status === 'done' && state.value.kind === 'ready' ? state.value.data.device : null
  return (
    <Section
      id="rank-distribution"
      title="Distribuția pozițiilor"
      description={`Câte cuvinte urmărite sunt în fiecare interval de poziții, săptămână de săptămână.${device ? ` Poziții pe ${device === 'mobile' ? 'mobil' : 'desktop'}, la ultima colectare a fiecărei săptămâni.` : ''}`}
      className={className}
    >
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă distribuția pozițiilor" skeletonClass="h-64">
        {(d) => (d.weeks.some((w) => w.counts) ? <Chart data={d} /> : <p className="text-[13px] text-text-2">Nicio colectare a pozițiilor în perioada aleasă.</p>)}
      </Resolved>
    </Section>
  )
}
