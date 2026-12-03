import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon, PlugsIcon, WarningIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { IsoDate, MetricStatus } from '../contracts'
import { cn } from '../lib/cn'
import { formatDate } from '../lib/format'
import { CoverageBadge } from './CoverageBadge'
import { InfoTip } from './ui/InfoTip'
import { coverageStateFor } from '../lib/metricView'
import { useMissingOnPage } from './MissingData'

export interface StatCardProps {
  label: string
  /** Definiția din tooltip: fiecare card își arată definiția (spec cap. 15). */
  definition: string
  /** Valoarea deja formatată de apelant (monedă, număr, procent); `null` = lipsă, nu zero. */
  valueText: string | null
  /** Variația deja formatată, cu direcția ei. */
  deltaText?: string | null
  deltaDirection?: 'up' | 'down' | 'flat' | null
  /** Direcția „bună" pentru culoarea variației; `neutral` (implicit) nu colorează. */
  goodWhen?: 'up' | 'down' | 'neutral'
  status: MetricStatus
  note?: string | null
  compareLabel?: string
  loading?: boolean
  /** Ca la KpiCard: întrebarea la care răspunde cardul în Overview. */
  category?: string
  /** Ultima zi cu date, când apelantul o are. Cardul nu afișează sursa (decizia AJ-2). */
  dataAsOf?: IsoDate | null
  detail?: ReactNode
  /** Legătura cardului spre lista din spatele numărului; stă în subsol, lângă stare. */
  action?: ReactNode
  /** Titlul stării fără valoare; implicit lipsa datelor în interval. Fără sursă, cardul nu se desenează (decizia AG). */
  emptyTitle?: string
}

const ICON = { up: ArrowUpRightIcon, down: ArrowDownRightIcon, flat: MinusIcon }

/**
 * Card pentru indicatori care nu sunt metrici din registru (Paid, Social): date importate, calculate de server.
 * Nu are EvidenceDrawer; arată definiția, valoarea sau lipsa explicată, variația și starea.
 */
export function StatCard({ label, definition, valueText, deltaText = null, deltaDirection = null, goodWhen = 'neutral', status, note = null, compareLabel, loading = false, category, dataAsOf = null, detail = null, action = null, emptyTitle = 'Fără date pentru interval' }: StatCardProps) {
  const empty = valueText === null
  const tone =
    !deltaDirection || deltaDirection === 'flat' || goodWhen === 'neutral' ? 'text-text-2' : (deltaDirection === goodWhen ? 'text-pos-text' : 'text-neg-text')
  const Icon = deltaDirection ? ICON[deltaDirection] : null
  // Fără sursă: cardul nu se desenează, pagina îl numește (decizia AG).
  const missing = !loading && status === 'not_connected'
  useMissingOnPage(label, missing, note)
  if (missing) return null

  return (
    // Sub `sm` (telefon), compact ca KpiCard: eticheta și starea sus, valoarea și variația jos.
    <article aria-label={label} data-status={status} className="flex h-full flex-col gap-3 rounded-xl border border-border bg-surface px-4 pb-3 pt-4 shadow-1 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-start max-sm:gap-x-3 max-sm:gap-y-2 max-sm:pt-3">
      <div className="flex min-h-5 flex-wrap items-center gap-1.5 max-sm:col-start-1 max-sm:row-start-1 max-sm:min-h-6">
        {(category || detail) && (
          <span className="flex basis-full items-center justify-between gap-2 max-sm:hidden">
            <span className="text-[11px] font-semibold uppercase leading-none tracking-[0.06em] text-text-3">{category}</span>
            {detail && <span className="flex-none">{detail}</span>}
          </span>
        )}
        <span className="text-[13px] font-semibold leading-snug text-text-2">{label}</span>
        <InfoTip>{definition}</InfoTip>
      </div>
      {loading ? (
        <div role="status" aria-label="Se încarcă" className="flex flex-1 flex-col gap-2.5 max-sm:col-span-2 max-sm:row-start-2">
          <div className="h-8 w-1/2 rounded-md bg-skeleton" />
          <div className="h-3 w-2/5 rounded bg-skeleton" />
        </div>
      ) : empty ? (
        <div className="flex flex-1 flex-col justify-center gap-1.5 py-1 max-sm:col-span-2 max-sm:row-start-2 max-sm:py-0">
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <PlugsIcon size={18} className="text-text-2" aria-hidden="true" />
            {emptyTitle}
          </div>
          {note && <p className="text-[13px] leading-snug text-text-2">{note}</p>}
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-1.5 max-sm:col-span-2 max-sm:row-start-2">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-display text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums max-sm:text-[24px]">{valueText}</span>
            {deltaText && Icon && (
              <span className={cn('inline-flex items-center gap-0.5 whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums', tone)}>
                <Icon size={12} weight="bold" aria-hidden="true" />
                {deltaText}
              </span>
            )}
          </div>
          {compareLabel && deltaText && <span className="text-[12px] leading-tight text-text-2 max-sm:hidden">{compareLabel}</span>}
          {note && (
            <p className="flex items-start gap-1.5 text-[12px] leading-snug text-text-2">
              {status === 'partial' && <WarningIcon size={13} className="mt-px flex-none text-warn-text" aria-hidden="true" />}
              <span>{note}</span>
            </p>
          )}
        </div>
      )}
      <div className="mt-auto flex min-w-0 items-center gap-2 whitespace-nowrap border-t border-border pt-2.5 text-[11.5px] text-text-2 max-sm:col-start-2 max-sm:row-start-1 max-sm:mt-0 max-sm:min-h-6 max-sm:border-t-0 max-sm:pt-0">
        {dataAsOf && (
          <span className="min-w-0 overflow-hidden text-ellipsis max-sm:hidden">
            Date până la <span className="font-mono text-[11px]">{formatDate(dataAsOf)}</span>
          </span>
        )}
        {action && <span className="min-w-0">{action}</span>}
        <span className="flex-1 max-sm:hidden" />

        <CoverageBadge state={coverageStateFor(status)} />
      </div>
    </article>
  )
}
