import { StarIcon } from '@phosphor-icons/react'
import type { CompetitionCell, IsoDate, MetricDirection, MetricItem, MetricStatus, MetricUnit } from '../contracts'
import { cn } from '../lib/cn'
import { formatDate, formatMetricValue } from '../lib/format'
import { useAgencyView } from './Audience'
import { CoverageBadge } from './CoverageBadge'
import { DataCard, DataCardList } from './ui/DataCard'
import { InfoTip } from './ui/InfoTip'
import { useIsPhone } from './ui/useIsPhone'
import { coveragePercent, coverageStateFor } from '../lib/metricView'
import { reasonFor } from '../lib/warnings'

export interface ComparisonColumn {
  key: string
  /** Eticheta scurtă (C1, C2, C3 sau numele brandului). */
  short: string
  /** Numele întreg, în `title` și pentru cititoarele de ecran. */
  full: string
  kind: 'brand' | 'competitor'
}

/**
 * O celulă: o metrică din provider (`MetricItem`), o valoare din matricea de Competiție (`CompetitionCell`) sau un
 * motiv explicit pentru care nu există date (de ex. competitorii nu au sursă). Motivul nu e o stare de metrică:
 * nu se fabrică un `MetricItem` pentru ce nu a venit de la server.
 */
export type ComparisonCell = MetricItem | CompetitionCell | { unavailable: string }

interface Resolved {
  value: number | null
  unit: MetricUnit
  status: MetricStatus
  coverage: number | null
  reason: string | null
}

const DEFAULT_REASON: Partial<Record<MetricStatus, string>> = {
  not_connected: 'Fără date pentru perioada selectată.',
  unavailable: 'Fără date pentru acest interval.',
  cannot_compute: 'Nu se poate calcula.',
}

/** Aduce cele trei tipuri de celulă la aceeași formă. `null` = celulă cu doar un motiv (N/A). */
function resolve(c: ComparisonCell | undefined, agency: boolean): Resolved | { unavailable: string } | null {
  if (!c) return null
  if ('unavailable' in c) return c
  // Decizia AV: clientului nu i se spune că datele sunt întârziate; celula rămâne „N/A”, fără motiv.
  if (!agency && c.status === 'stale') return { value: c.value, unit: c.unit, status: c.status, coverage: c.coverage, reason: null }
  if ('metric_key' in c) return { value: c.value, unit: c.unit, status: c.status, coverage: c.coverage, reason: c.value === null ? reasonFor(c) : null }
  return { value: c.value, unit: c.unit, status: c.status, coverage: c.coverage, reason: c.value === null ? (c.reason ?? DEFAULT_REASON[c.status] ?? null) : c.reason }
}

export interface ComparisonRow {
  key: string
  label: string
  /** Definiția rândului, în tooltip. */
  definition?: string
  /** Din registru. `neutral` = fără direcție bună: nu se marchează cea mai bună valoare. */
  direction?: MetricDirection
  cells: Record<string, ComparisonCell>
}

export interface ComparisonGroup {
  name: string
  /** Canalul grupului, cum îl trimite serverul (de ex. „Răspunsuri AI”). Câmpul se numește `source` în contract; nu poartă numele instrumentului (decizia AL). */
  source?: string
  rows: ComparisonRow[]
}

interface ComparisonTableProps {
  caption: string
  columns: ComparisonColumn[]
  groups: ComparisonGroup[]
  /** Versiunea setului de competitori și data efectivă (spec 2.4). */
  setVersion?: number
  effectiveFrom?: IsoDate
  dataAsOf?: IsoDate | null
  /** Notă de subsol suplimentară; motivele pentru N/A se adaugă automat. */
  note?: string
  /** Numărul de rânduri de schelet cât timp se încarcă. */
  loading?: boolean
}

/**
 * „Cea mai bună valoare" se marchează doar când toate celulele rândului sunt complete (`ok`).
 * O diferență de acoperire împiedică formularea automată a unui clasament (spec 2.4).
 */
function bestKey(row: ComparisonRow, columns: ComparisonColumn[]): string | null {
  const cells = columns.map((c) => [c.key, resolve(row.cells[c.key], true)] as const)
  const complete = (r: ReturnType<typeof resolve>): r is Resolved => !!r && 'status' in r && r.status === 'ok' && r.value !== null
  if (cells.length < 2 || cells.some(([, r]) => !complete(r))) return null
  const direction = row.direction ?? 'higher_is_better'
  if (direction === 'neutral') return null
  const higher = direction === 'higher_is_better'
  let best: string | null = null
  let bestVal = 0
  let tie = false
  for (const [key, r] of cells) {
    if (!complete(r) || r.value === null) continue
    const v = r.value
    if (best === null || (higher ? v > bestVal : v < bestVal)) {
      best = key
      bestVal = v
      tie = false
    } else if (v === bestVal) tie = true
  }
  return tie ? null : best
}

/** Conținutul unei celule: valoarea (cu acoperirea și marcajul celei mai bune) sau „N/A" cu motivul. */
function CellValue({ row, column, best }: { row: ComparisonRow; column: ComparisonColumn; best: string | null }) {
  const agency = useAgencyView()
  const v = resolve(row.cells[column.key], agency)
  const shown = v && 'status' in v && v.value !== null ? { ...v, value: v.value } : null
  const reason = !v ? null : 'unavailable' in v ? v.unavailable : shown ? null : v.reason
  const isBest = best === column.key
  return shown ? (
    <span className="inline-flex items-center justify-end gap-1.5">
      {isBest && (
        <>
          <StarIcon size={12} weight="fill" aria-hidden="true" />
          <span className="sr-only">Cea mai bună valoare:</span>
        </>
      )}
      {formatMetricValue(shown.value, shown.unit, 'currency' in shown && typeof shown.currency === 'string' ? shown.currency : null)}
      {shown.status !== 'ok' && <CoverageBadge state={coverageStateFor(shown.status)} pct={coveragePercent(shown.coverage)} />}
    </span>
  ) : (
    <span title={reason ?? undefined} className="text-text-3">
      Fără date
      {reason && <span className="sr-only">: {reason}</span>}
    </span>
  )
}

export function ComparisonTable({ caption, columns, groups, setVersion, effectiveFrom, dataAsOf, note, loading = false }: ComparisonTableProps) {
  const phone = useIsPhone()
  const agency = useAgencyView()
  if (loading) {
    return <div role="status" aria-label="Se încarcă comparația" className="h-64 rounded-xl bg-skeleton" />
  }

  const reasons: string[] = []
  const partials: string[] = []
  for (const g of groups) {
    for (const r of g.rows) {
      for (const c of columns) {
        const v = resolve(r.cells[c.key], agency)
        const reason = !v ? null : 'unavailable' in v ? v.unavailable : v.value === null ? v.reason : null
        if (reason && !reasons.includes(reason)) reasons.push(reason)
        // O valoare cu acoperire incompletă se afișează, iar motivul ei apare în subsol.
        if (v && 'status' in v && v.value !== null && v.status !== 'ok' && v.reason && !partials.includes(v.reason)) partials.push(v.reason)
      }
    }
  }
  const anyBest = groups.some((g) => g.rows.some((r) => bestKey(r, columns) !== null))

  return (
    <div className="flex flex-col gap-3">
      {(setVersion !== undefined || effectiveFrom || dataAsOf) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-text-2">
          {setVersion !== undefined && (
            <span>
              Set de competitori <strong className="font-semibold text-text">v{setVersion}</strong>
            </span>
          )}
          {effectiveFrom && (
            <span>
              Efectiv din <span className="font-mono text-[12px] text-text">{formatDate(effectiveFrom)}</span>
            </span>
          )}
          {dataAsOf && (
            <span>
              Date până la <span className="font-mono text-[12px] text-text">{formatDate(dataAsOf)}</span>
            </span>
          )}
        </div>
      )}
      {phone ? (
        // Telefon: un card pe metrică, cu brandul și competitorii unul sub altul (numele întreg, nu C1-C3).
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.name} aria-label={g.name} className="flex flex-col gap-2">
              <h3 className="text-[12.5px] font-semibold text-text">
                {g.name}
                {g.source && <span className="ml-2 font-normal text-text-2">Canal: {g.source}</span>}
              </h3>
              <DataCardList label={`${caption}: ${g.name}`}>
                {g.rows.map((r) => {
                  const best = bestKey(r, columns)
                  return (
                    <DataCard
                      key={r.key}
                      title={
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          {r.label}
                          {r.definition && <InfoTip label={`Ce înseamnă ${r.label}`}>{r.definition}</InfoTip>}
                        </span>
                      }
                      fields={columns.map((c) => ({
                        key: c.key,
                        label: <span className={cn(c.kind === 'brand' && 'font-semibold text-accent-text')}>{c.full}</span>,
                        value: (
                          <span className={cn(best === c.key && 'font-semibold text-accent-text')}>
                            <CellValue row={r} column={c} best={best} />
                          </span>
                        ),
                      }))}
                    />
                  )
                })}
              </DataCardList>
            </section>
          ))}
        </div>
      ) : (
        <div className="scroll-x relative rounded-xl border border-border">
          <table className="w-full border-collapse text-[13px]">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-b border-border bg-surface-2 text-text-2">
                {/* Prima coloană rămâne pe loc la derularea orizontală (telefon): metrica e mereu lângă valori. */}
                <th scope="col" className="sticky left-0 z-[1] bg-surface-2 px-4 py-2.5 text-left text-[12px] font-semibold">Metrică</th>
                {columns.map((c) => (
                  <th key={c.key} scope="col" title={c.full} className={cn('px-4 py-2.5 text-right text-[12px] font-semibold', c.kind === 'brand' && 'text-accent-text')}>
                    <span aria-hidden="true">{c.short}</span>
                    <span className="sr-only">{c.full}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.name}>
                <tr className="bg-surface-2/60">
                  <th scope="colgroup" colSpan={columns.length + 1} className="px-4 py-2 text-left text-[12px] font-semibold text-text">
                    <span className="sticky left-4">
                      {g.name}
                      {g.source && <span className="ml-2 font-normal text-text-2">Canal: {g.source}</span>}
                    </span>
                  </th>
                </tr>
                {g.rows.map((r) => {
                  const best = bestKey(r, columns)
                  return (
                    <tr key={r.key} className="border-t border-border">
                      <th scope="row" className="sticky left-0 z-[1] min-w-32 bg-surface px-4 py-2.5 text-left font-medium text-text focus-within:z-[2] hover:z-[2]">
                        <span className="inline-flex items-center gap-1.5">
                          {r.label}
                          {r.definition && <InfoTip label={`Ce înseamnă ${r.label}`}>{r.definition}</InfoTip>}
                        </span>
                      </th>
                      {columns.map((c) => (
                        <td key={c.key} className={cn('px-4 py-2.5 text-right tabular-nums', best === c.key && 'font-semibold text-accent-text')}>
                          <CellValue row={r} column={c} best={best} />
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <div className="flex flex-col gap-1 text-[12px] leading-snug text-text-2">
        {anyBest && <p>Cea mai bună valoare pe rând e marcată doar când toate celulele rândului au date complete.</p>}
        {reasons.map((r) => (
          <p key={r}>Fără date: {r}</p>
        ))}
        {partials.map((r) => (
          <p key={r}>Date parțiale: {r}</p>
        ))}
        {note && <p>{note}</p>}
      </div>
    </div>
  )
}
