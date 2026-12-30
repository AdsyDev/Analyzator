import { ArrowRightIcon } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import contours from '../../assets/sig-a.svg'
import type { Insight, InsightsSummary, ProviderResult } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatRange } from '../../lib/format'
import { ProviderProblem } from '../../routing/pages'
import { Card, more, skeleton } from './BoardCards'
import { latestPublished } from './InsightSections'

/**
 * „Analiza lunii” din machetă: concluzia celei mai recente analize publicate și drumul spre ea. Fără analiză publicată
 * nu se desenează nimic (decizia BX); eroarea și lipsa sursei le spune secțiunea de interpretare, mai jos în pagină.
 */
export function MonthHero({ state, href }: { state: AsyncState<ProviderResult<Insight[]>>; href: string }) {
  if (state.status === 'loading') return skeleton('Se încarcă analiza lunii', 'h-56')
  const latest = state.status === 'done' && state.value.kind === 'ready' ? latestPublished(state.value.data) : null
  if (!latest) return null
  return (
    <section aria-labelledby="month-hero" className="az-rise relative flex min-w-0 flex-col items-start gap-4 overflow-hidden rounded-xl bg-hero px-5 py-6 text-hero-text sm:px-8 sm:py-8 print:break-inside-avoid">
      <img src={contours} alt="" aria-hidden="true" className="pointer-events-none absolute -right-[330px] -top-[130px] w-[720px] max-w-none opacity-20 print:hidden" />
      <p className="eyebrow relative text-hero-label">Analiza lunii</p>
      <h2 id="month-hero" className="relative max-w-[26ch] text-[22px] font-normal leading-[1.25] sm:text-[26px]">{latest.title}</h2>
      <p className="relative line-clamp-4 max-w-[60ch] text-[15px] leading-relaxed text-hero-soft">{latest.summary}</p>
      <p className="relative font-mono text-[12px] text-hero-label">{formatRange(latest.period.from, latest.period.to)}</p>
      <Link to={href} className="relative mt-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2 text-[15px] font-medium text-[var(--hero-bg)] transition-colors hover:bg-hero-soft focus-visible:outline-white">
        Citește analiza și dovezile
        <ArrowRightIcon size={16} aria-hidden="true" />
      </Link>
    </section>
  )
}

const ROWS = [
  { key: 'open', label: 'Deschise', cls: 'bg-warn-soft text-warn-text' },
  { key: 'in_progress', label: 'În lucru', cls: 'bg-accent-soft text-accent-text' },
  { key: 'closed', label: 'Încheiate', cls: 'bg-pos-soft text-pos-text' },
] as const

/** Numărătorile din „Tabla de acțiuni”, aceleași ca în modul (`brand_insights_summary`). Fără nicio acțiune, cardul nu ocupă loc. */
export function ActionCounts({ state, onRetry, href }: { state: AsyncState<ProviderResult<InsightsSummary>>; onRetry: () => void; href: string }) {
  let body
  let description: string | undefined
  if (state.status === 'loading') body = skeleton('Se încarcă tabla de acțiuni', 'h-40')
  else if (state.status === 'failed') body = <ProviderProblem result={{ kind: 'error', message: state.message }} onRetry={onRetry} />
  else if (state.value.kind !== 'ready') body = <ProviderProblem result={state.value} onRetry={onRetry} />
  else {
    const { actions, window: w } = state.value.data
    if (actions.open + actions.in_progress + actions.closed === 0) return null
    description = `Cele încheiate sunt din ultimele ${formatInteger(w.days)} de zile.`
    body = (
      <dl className="flex flex-col gap-2.5">
        {ROWS.map((r) => (
          <div key={r.key} className={`flex items-center justify-between gap-3 rounded-lg px-4 py-3 ${r.cls}`}>
            <dt className="text-[15px]">{r.label}</dt>
            <dd className="text-[22px] font-medium leading-none tabular-nums">{formatInteger(actions[r.key])}</dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <Card id="action-counts" title="Tabla de acțiuni" description={description}>
      {body}
      <div className="mt-auto pt-1">{more(href, 'Deschide tabla')}</div>
    </Card>
  )
}
