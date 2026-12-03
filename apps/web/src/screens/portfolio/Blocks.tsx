import { ArrowUpRightIcon, ClockIcon, EyeIcon, MinusIcon } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import type { Brand, MetricItem, PortfolioAction, PortfolioStatus, PortfolioTrend, ProviderResult } from '../../contracts'
import { MissingData, ReadyMark } from '../../components/MissingData'
import { StatCard } from '../../components/StatCard'
import { StatusChip, type ChipTone } from '../../components/ui/Chip'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import { formatDate, formatInteger } from '../../lib/format'
import { useMetricView } from '../../components/Audience'
import { brandPath } from '../../lib/navigation'
import { Section } from '../shared/Section'

/** `undefined` cât se încarcă. */
export type StatusState = ProviderResult<PortfolioStatus> | undefined

export interface PortfolioRow {
  brand: Brand
  /** `undefined` cât se încarcă; `null` când indicatorii brandului nu au putut fi citiți (rândul rămâne, cu motivul). */
  items: MetricItem[] | null | undefined
  error: string | null
  status: StatusState
}

const TREND: Record<PortfolioTrend, { label: string; tone: ChipTone; Icon: typeof EyeIcon; order: number }> = {
  watch: { label: 'De urmărit', tone: 'warn', Icon: EyeIcon, order: 0 },
  stable: { label: 'Stabil', tone: 'neutral', Icon: MinusIcon, order: 1 },
  growing: { label: 'În creștere', tone: 'pos', Icon: ArrowUpRightIcon, order: 2 },
}
const NO_COMPARISON = 'Niciun indicator din tabel nu are valoare de comparație în perioada aleasă.'
const plural = (n: number, one: string, many: string) => `${formatInteger(n)} ${n === 1 ? one : many}`
const ready = (s: StatusState) => (s?.kind === 'ready' ? s.data : null)

export const trendLabel = (s: StatusState): string | null => {
  const d = ready(s)
  return d?.status ? TREND[d.status].label : null
}
export const trendOrder = (s: StatusState): number | null => {
  const d = ready(s)
  return d?.status ? TREND[d.status].order : null
}

/** Celula „Stare”: eticheta hotărâtă de server și, dedesubt, pe ce se sprijină. Culoarea doar întărește textul. */
export function TrendCell({ state }: { state: StatusState }) {
  if (state === undefined) return <span aria-hidden="true" className="inline-block h-4 w-16 animate-pulse rounded bg-skeleton align-middle" />
  if (state.kind === 'error') return <span className="text-text-3" title={state.message}>Indisponibilă</span>
  if (state.kind === 'not_connected') return <span className="text-text-3">Fără date</span>
  const s = state.data
  if (s.status === null) return <span className="text-text-3" title={NO_COMPARISON}>Fără comparație</span>
  const t = TREND[s.status]
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <StatusChip tone={t.tone} icon={<t.Icon size={12} weight="bold" aria-hidden="true" />}>{t.label}</StatusChip>
      <span className="text-[12px] leading-tight text-text-2">
        {formatInteger(s.up)} în creștere, {formatInteger(s.down)} în scădere
      </span>
    </span>
  )
}

/**
 * Cardurile Portofoliului. Sunt numărători peste rândurile paginii (câte branduri, câte dintre ele „de urmărit”, câte
 * acțiuni), nu formule de indicatori: starea fiecărui brand și numărul lui de acțiuni vin de la server, pe brand.
 * Un brand care nu a putut fi citit nu e numărat ca zero: cardul spune că numărătoarea e parțială.
 */
export function PortfolioCards({ rows }: { rows: PortfolioRow[] }) {
  const loading = rows.some((r) => r.status === undefined)
  const read = rows.flatMap((r) => (r.status?.kind === 'ready' ? [r.status.data] : []))
  const failed = rows.filter((r) => r.status?.kind === 'error').length
  const off = rows.find((r) => r.status?.kind === 'not_connected')?.status
  // Fără nicio stare citită și fără erori: datele nu există încă (cardurile nu se desenează, pagina le numește).
  const missing = !loading && read.length === 0 && failed === 0
  const status = missing ? 'not_connected' : read.length === 0 ? 'unavailable' : failed > 0 ? 'partial' : 'ok'
  const failedNote = failed > 0 ? `${plural(failed, 'brand nu a putut fi citit', 'branduri nu au putut fi citite')}.` : null
  const reason = off?.kind === 'not_connected' ? off.reason : null

  const compared = read.filter((s) => s.status !== null)
  const watch = compared.filter((s) => s.status === 'watch').length
  const count = (pick: (s: PortfolioStatus) => number) => read.reduce((n, s) => n + pick(s), 0)
  const open = count((s) => s.open_actions.value)
  const inProgress = count((s) => s.open_actions.in_progress)
  const overdue = count((s) => s.open_actions.overdue)

  const decliningNote = [compared.length > 0 && compared.length < rows.length ? `Din ${plural(compared.length, 'brand', 'branduri')} cu valori de comparație.` : null, failedNote].filter(Boolean).join(' ')
  const actionsNote = [open > 0 ? `${formatInteger(inProgress)} în lucru, ${formatInteger(overdue)} cu termenul depășit.` : null, failedNote].filter(Boolean).join(' ')

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-4" data-testid="portfolio-cards">
      <StatCard label="Branduri urmărite" definition="Spațiile de brand active la care ai acces. Sunt rândurile din tabelul de mai jos." valueText={formatInteger(rows.length)} status="ok" />
      <StatCard
        label="Branduri cu scădere"
        definition="Brandurile la care cel puțin doi dintre indicatorii din tabel au scăzut față de perioada de comparație. În tabel au starea „De urmărit”."
        valueText={read.length === 0 || compared.length === 0 ? null : formatInteger(watch)}
        emptyTitle={read.length === 0 ? 'Nu am putut citi datele' : 'Fără comparație în perioadă'}
        status={status}
        note={missing ? reason : read.length > 0 && compared.length === 0 ? NO_COMPARISON : decliningNote || null}
        loading={loading}
      />
      <StatCard
        label="Acțiuni deschise"
        definition="Acțiunile deschise sau în lucru din analizele publicate ale brandurilor tale. Cele încheiate și cele anulate nu se numără."
        valueText={read.length === 0 ? null : formatInteger(open)}
        emptyTitle="Nu am putut citi datele"
        status={status}
        note={missing ? reason : actionsNote || null}
        loading={loading}
      />
    </div>
  )
}

const RATE_KEY = 'ai_mention_rate'

/**
 * Rata de mențiune a fiecărui brand, cu valorile de pe rândurile tabelului (același răspuns `brand_metrics`).
 * Bara desenează procentul pe o axă fixă de la 0 la 100; ordinea e de la cea mai mare rată.
 */
export function MentionRateBars({ rows, label, search, className }: { rows: PortfolioRow[]; label: string; search: string; className?: string }) {
  const viewOf = useMetricView()
  const entries = rows.map((r) => ({ row: r, item: r.items?.find((i) => i.metric_key === RATE_KEY) ?? null }))
  const withValue = entries
    .flatMap((e) => (e.item && e.item.value !== null && e.item.unit === 'percent' ? [{ brand: e.row.brand, item: e.item, value: e.item.value }] : []))
    .sort((a, b) => b.value - a.value)
  const loading = rows.some((r) => r.items === undefined)
  const without = entries.filter((e) => e.row.items !== undefined && !withValue.some((w) => w.brand.id === e.row.brand.id))
  const unread = without.filter((e) => e.row.items === null).length
  const reason = without.map((e) => (e.item ? viewOf(e.item).emptyReason : null)).find((r) => r) ?? null

  return (
    <Section id="mention-rate" title={`${label}, pe branduri`} description="Valorile sunt cele din tabel, pe perioada aleasă." className={className}>
      {withValue.length > 0 ? (
        <>
          <ReadyMark />
          <ul aria-label={`${label}, pe branduri`} className="flex flex-col gap-3">
            {withValue.map(({ brand, item, value }) => {
              const v = viewOf(item)
              return (
                <li key={brand.id} data-testid="rate-row" className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 max-sm:grid-cols-[minmax(0,1fr)_auto]" title={v.deltaText ? `${brand.name}: ${v.valueText}, ${v.deltaText} față de perioada de comparație` : `${brand.name}: ${v.valueText}`}>
                  <Link to={{ pathname: brandPath(brand.id, 'overview'), search }} className="truncate text-[13.5px] font-semibold text-accent-text hover:underline">
                    {brand.name}
                  </Link>
                  <span aria-hidden="true" className="block h-2.5 overflow-hidden rounded-full bg-surface-2 max-sm:col-span-2 max-sm:row-start-2">
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
                  </span>
                  <span className="text-right text-[13.5px] font-semibold tabular-nums">{v.valueText}</span>
                </li>
              )
            })}
          </ul>
          {!loading && without.length > 0 && (
            <p className="text-[12.5px] leading-snug text-text-2">
              Fără valoare în perioadă: {without.map((e) => e.row.brand.name).join(', ')}.
            </p>
          )}
        </>
      ) : loading ? (
        <div role="status" aria-label="Se încarcă" className="h-28 animate-pulse rounded-lg bg-skeleton" />
      ) : unread === without.length && unread > 0 ? (
        // Eroare, nu lipsă: motivul fiecărui brand e pe rândul lui din tabel.
        <p role="alert" className="text-[13px] leading-snug text-neg-text">Rata de mențiune nu a putut fi citită. Motivul e pe rândul fiecărui brand, în tabel.</p>
      ) : (
        <MissingData reason={reason} />
      )}
    </Section>
  )
}

interface ActionRow {
  brand: Brand
  action: PortfolioAction
}

const ACTION_STATE: Record<PortfolioAction['state'], { label: string; tone: ChipTone }> = {
  open: { label: 'Deschisă', tone: 'neutral' },
  in_progress: { label: 'În lucru', tone: 'accent' },
}

/** Acțiunile deschise sau în lucru din analizele publicate, de la toate brandurile, în ordinea termenului. */
export function OpenActions({ rows, search, className }: { rows: PortfolioRow[]; search: string; className?: string }) {
  const loading = rows.some((r) => r.status === undefined)
  const read = rows.flatMap((r) => (r.status?.kind === 'ready' ? [{ brand: r.brand, data: r.status.data }] : []))
  const failed = rows.filter((r) => r.status?.kind === 'error')
  const off = rows.find((r) => r.status?.kind === 'not_connected')?.status
  const actions: ActionRow[] = read
    .flatMap(({ brand, data }) => data.actions.map((action) => ({ brand, action })))
    // Cele fără termen la urmă, ca pe server.
    .sort((a, b) => (a.action.due_date ?? '9999-12-31').localeCompare(b.action.due_date ?? '9999-12-31') || a.brand.name.localeCompare(b.brand.name, 'ro'))
  const cut = read.filter(({ data }) => data.open_actions.value > data.actions.length)

  const columns: Column<ActionRow>[] = [
    {
      key: 'brand',
      header: 'Brand',
      sortValue: (r) => r.brand.name,
      render: (r) => (
        <Link to={{ pathname: brandPath(r.brand.id, 'insights'), search }} className="font-semibold text-accent-text hover:underline">
          {r.brand.name}
        </Link>
      ),
    },
    { key: 'action', header: 'Acțiune', cardTitle: true, sortValue: (r) => r.action.title, render: (r) => r.action.title },
    {
      key: 'due',
      header: 'Termen',
      sortValue: (r) => r.action.due_date,
      render: (r) => (r.action.due_date ? <span className="whitespace-nowrap tabular-nums">{formatDate(r.action.due_date)}</span> : <span className="text-text-3">Fără termen</span>),
    },
    {
      key: 'state',
      header: 'Stare',
      sortValue: (r) => `${r.action.overdue ? 0 : 1}${r.action.state}`,
      exportValue: (r) => `${ACTION_STATE[r.action.state].label}${r.action.overdue ? ', întârziată' : ''}`,
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <StatusChip tone={ACTION_STATE[r.action.state].tone}>{ACTION_STATE[r.action.state].label}</StatusChip>
          {r.action.overdue && <StatusChip tone="neg" icon={<ClockIcon size={12} weight="bold" aria-hidden="true" />}>Întârziată</StatusChip>}
        </span>
      ),
    },
  ]

  return (
    <Section id="open-actions" title="Acțiuni deschise pe branduri" description="Acțiunile deschise sau în lucru din analizele publicate, în ordinea termenului. Deschide brandul ca să le vezi în analiza lor." className={className}>
      {read.length > 0 ? (
        <>
          <ReadyMark />
          <SortableTable caption="Acțiuni deschise pe branduri" columns={columns} rows={actions} rowKey={(r) => r.action.id} pageSize={10} emptyText="Nicio acțiune deschisă în analizele publicate." />
          {cut.length > 0 && (
            <p className="text-[12.5px] leading-snug text-text-2">
              Pentru {cut.map((c) => c.brand.name).join(', ')} sunt afișate primele {formatInteger(Math.max(...cut.map((c) => c.data.actions.length)))} acțiuni; restul sunt în Analize și acțiuni.
            </p>
          )}
        </>
      ) : loading ? (
        <div role="status" aria-label="Se încarcă" className="h-28 animate-pulse rounded-lg bg-skeleton" />
      ) : failed.length === 0 ? (
        <MissingData reason={off?.kind === 'not_connected' ? off.reason : null} />
      ) : null}
      {failed.length > 0 && (
        <p role="alert" className="text-[13px] leading-snug text-neg-text">
          Acțiunile nu au putut fi citite pentru {failed.map((r) => r.brand.name).join(', ')}. Reîncarcă pagina ca să încerci din nou.
        </p>
      )}
    </Section>
  )
}
