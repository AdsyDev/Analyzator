import { ArrowDownRightIcon, ArrowUpRightIcon, ClockIcon, MinusIcon, PlugsIcon, WarningCircleIcon, WarningIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { MetricDirection, MetricItem, TrendPoint } from '../contracts'
import { formatDate } from '../lib/format'
import { cn } from '../lib/cn'
import { coveragePercent, isGoodChange, type DeltaDirection } from '../lib/metricView'
import { useMetricView } from './Audience'
import { sparkPaths } from '../lib/spark'
import { CoverageBadge } from './CoverageBadge'
import { Button } from './ui/Button'
import { InfoTip } from './ui/InfoTip'
import { useMissingOnPage } from './MissingData'

export interface KpiCardProps {
  label: string
  /** Formula din registrul de metrici („cum se calculează”), în tooltip. */
  definition: string
  /** Explicația pe scurt din registru (`help_ro`), primul rând al tooltipului. Fără ea, tooltipul arată doar formula. */
  help?: string | null
  /** Eticheta tehnică din registru (`tech_label`, de ex. „Clicks”), afișată discret lângă nume. Niciodată numele sursei. */
  tech?: string | null
  /** `null` cât timp se încarcă. */
  metric: MetricItem | null
  loading?: boolean
  /** Mesajul unei erori de încărcare; diferit de lipsa sursei. */
  error?: string | null
  spark?: readonly TrendPoint[]
  /** `direction` din registru. `lower_is_better` inversează culorile; `neutral` nu colorează variația. */
  direction?: MetricDirection
  /** `aggregation_label` din registru (de ex. „medie în perioadă"), afișat lângă etichetă. */
  qualifier?: string | null
  compareLabel?: string
  /** Înlocuiește motivul stării goale (de ex. indicator fără definiție în registru); nu schimbă starea. */
  emptyReason?: string | null
  /** Înlocuiește titlul stării goale (de ex. „Indicator nedefinit”); nu schimbă starea. */
  emptyTitle?: string | null
  /** Întrebarea la care răspunde cardul în Overview (de ex. „Vizibilitate AI"); eticheta rămâne numele exact al metricii. */
  category?: string
  /** Un rând în plus, deja calculat de server și formatat de apelant (de ex. ponderea negativă revizuită). */
  extra?: string | null
  /** Link spre detaliul din modul, cu aceleași filtre; apelantul îl construiește (cardul nu știe de rute). */
  detail?: ReactNode
  onOpen: () => void
  onRetry?: () => void
}

function deltaTone(dir: DeltaDirection, direction: MetricDirection): string {
  const good = isGoodChange(direction, dir)
  if (good === null) return 'text-text-2'
  return good ? 'text-pos-text' : 'text-neg-text'
}

const DELTA_ICON: Record<DeltaDirection, typeof ArrowUpRightIcon> = {
  up: ArrowUpRightIcon,
  down: ArrowDownRightIcon,
  flat: MinusIcon,
}

export function KpiCard({ label, definition, help = null, tech = null, metric, loading = false, error = null, spark, direction = 'higher_is_better', qualifier = null, compareLabel, emptyReason = null, emptyTitle = null, category, extra = null, detail = null, onOpen, onRetry }: KpiCardProps) {
  const viewOf = useMetricView()
  const base = metric ? viewOf(metric) : null
  const view = base && !base.hasValue ? { ...base, emptyReason: emptyReason ?? base.emptyReason, emptyTitle: emptyTitle ?? base.emptyTitle } : base
  const paths = spark ? sparkPaths(spark) : { line: '', area: '' }
  const state = loading ? 'loading' : error ? 'error' : 'ready'
  // Fără sursă (și nu un indicator nedefinit, care are titlul lui): cardul nu se desenează, pagina îl numește (decizia AG).
  const missing = state === 'ready' && metric?.status === 'not_connected' && emptyTitle === null
  useMissingOnPage(label, missing, view?.emptyReason ?? null)
  if (missing) return null

  // Sub `sm` (telefon), cardul e compact, pe două rânduri: eticheta și acoperirea sus, valoarea, variația și un
  // sparkline mic jos. „Date până la" și perioada de comparație rămân în EvidenceDrawer; stările nu se schimbă.
  // Cardul nu afișează sursa (decizia AJ-2): canalul e în EvidenceDrawer, instrumentul doar în paginile agenției.
  return (
    <article
      aria-label={label}
      data-state={state}
      data-status={metric?.status}
      className="az-rise group relative flex h-full flex-col gap-3 rounded-xl border border-border bg-surface px-[18px] pb-4 pt-[18px] transition-[box-shadow,transform] duration-[250ms] hover:-translate-y-[3px] hover:shadow-2 print:break-inside-avoid max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-start max-sm:gap-x-3 max-sm:gap-y-2 max-sm:pt-3"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Deschide dovezile pentru ${label}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
      />
      <div className="pointer-events-none relative flex min-h-5 flex-wrap items-center gap-1.5 max-sm:col-start-1 max-sm:row-start-1 max-sm:min-h-6">
        {(category || detail) && (
          <span className="flex basis-full items-center justify-between gap-2 max-sm:hidden">
            <span className="text-[11px] font-semibold uppercase leading-none tracking-[0.06em] text-text-3">{category}</span>
            {detail && <span className="pointer-events-auto relative z-10 flex-none">{detail}</span>}
          </span>
        )}
        <span className="text-[13.5px] font-semibold leading-snug text-text">{label}</span>
        {tech && tech !== label && <span className="text-[11.5px] leading-snug text-text-3">{tech}</span>}
        {qualifier && <span className="text-[11.5px] leading-snug text-text-3">{qualifier}</span>}
        <span className="pointer-events-auto relative z-10">
          <InfoTip>
            {help ? (
              <>
                <span className="block">{help}</span>
                <span className="mt-1.5 block text-text-2">{definition}</span>
              </>
            ) : (
              definition
            )}
          </InfoTip>
        </span>
      </div>

      <div className="pointer-events-none relative flex flex-1 flex-col gap-3 max-sm:col-span-2 max-sm:row-start-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-2">
        {state === 'loading' && (
          <div role="status" aria-label="Se încarcă" className="flex flex-1 flex-col gap-2.5 max-sm:col-span-2">
            <div className="h-8 w-1/2 rounded-md bg-skeleton" />
            <div className="h-3 w-2/5 rounded bg-skeleton" />
            <div className="h-[34px] w-full rounded-md bg-skeleton max-sm:hidden" />
          </div>
        )}

        {state === 'error' && (
          <div className="flex flex-1 flex-col justify-center gap-2 max-sm:col-span-2">
            <div className="flex items-center gap-2 font-display text-[20px] leading-tight text-text">
              <WarningCircleIcon size={18} className="text-neg-text" aria-hidden="true" />
              Nu am putut încărca datele
            </div>
            <p className="text-[13px] leading-snug text-text-2">{error}</p>
            {onRetry && (
              <span className="pointer-events-auto relative z-10 self-start">
                <Button onClick={onRetry}>Reîncearcă</Button>
              </span>
            )}
          </div>
        )}

        {state === 'ready' && view && !view.hasValue && (
          <div className="flex flex-1 flex-col justify-center gap-1.5 py-1 max-sm:col-span-2 max-sm:py-0">
            <div className="flex items-center gap-2 font-display text-[20px] leading-tight text-text">
              <PlugsIcon size={18} className="text-text-2" aria-hidden="true" />
              {view.emptyTitle}
            </div>
            {view.emptyReason && <p className="text-[13px] leading-snug text-text-2">{view.emptyReason}</p>}
            {view.notes.map((n) => (
              <p key={n} className="text-[12px] leading-snug text-text-2">{n}</p>
            ))}
          </div>
        )}

        {state === 'ready' && view?.hasValue && (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-display text-[34px] leading-none tabular-nums text-text max-sm:text-[28px]">{view.valueText}</span>
                {view.deltaText && view.deltaDirection && (() => {
                  const Icon = DELTA_ICON[view.deltaDirection]
                  return (
                    <span className={cn('inline-flex items-center gap-0.5 whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums', deltaTone(view.deltaDirection, direction))}>
                      <Icon size={12} weight="bold" aria-hidden="true" />
                      {view.deltaText}
                    </span>
                  )
                })()}
              </div>
              {compareLabel && view.deltaText && <span className="text-[12px] leading-tight text-text-2 max-sm:hidden">{compareLabel}</span>}
            </div>
            {paths.line && (
              <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" className="block h-[34px] w-full overflow-visible max-sm:h-7 max-sm:w-[84px]">
                <path d={paths.area} className="fill-accent opacity-[0.08]" />
                <path d={paths.line} vectorEffect="non-scaling-stroke" className="fill-none stroke-accent" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            )}
            {view.caveat && (
              <div
                className={cn(
                  'flex items-start gap-1.5 text-[12px] leading-snug max-sm:col-span-2',
                  metric?.status === 'stale' || metric?.status === 'base_zero' ? 'text-text-2' : 'text-warn-text',
                )}
              >
                {metric?.status === 'stale' ? <ClockIcon size={13} className="mt-px flex-none" aria-hidden="true" /> : <WarningIcon size={13} className="mt-px flex-none" aria-hidden="true" />}
                <span>{view.caveat}</span>
              </div>
            )}
            {view.notes.map((n) => (
              <p key={n} className="text-[12px] leading-snug text-text-2 max-sm:col-span-2">{n}</p>
            ))}
            {extra && <p className="text-[12px] leading-snug text-text-2 max-sm:col-span-2">{extra}</p>}
          </>
        )}
      </div>

      <div className="pointer-events-none relative mt-auto flex min-w-0 items-center gap-2 whitespace-nowrap border-t border-border pt-2.5 text-[11.5px] text-text-2 max-sm:col-start-2 max-sm:row-start-1 max-sm:mt-0 max-sm:min-h-6 max-sm:border-t-0 max-sm:pt-0">
        {metric?.data_as_of && (
          <span className="min-w-0 overflow-hidden text-ellipsis max-sm:hidden">
            Date până la <span className="font-mono text-[11px]">{formatDate(metric.data_as_of)}</span>
          </span>
        )}
        <span className="flex-1 max-sm:hidden" />
        {state === 'ready' && view && <CoverageBadge state={view.coverage} pct={coveragePercent(metric?.coverage ?? null)} />}
      </div>
    </article>
  )
}
