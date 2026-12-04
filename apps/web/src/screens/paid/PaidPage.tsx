import type { Brand, PaidFilters, PaidPlatform, QueryContext } from '../../contracts'
import { PAID_PLATFORMS } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { EmptyState } from '../../components/EmptyState'
import { formatDate, formatDateTime, formatDayMonth, formatRange } from '../../lib/format'
import { periodEndingAt } from '../../lib/period'
import { useLayout } from '../../routing/AppLayout'
import { BRAND_MODULES } from '../../routing/modules'
import { ProviderProblem } from '../../routing/pages'
import { ImportGate } from '../shared/ImportGate'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { BudgetSection } from './BudgetSection'
import { CampaignsTable } from './CampaignsTable'
import { PaidKpis } from './PaidKpis'
import { PaidTable } from './PaidTable'
import { PlatformSpend } from './PlatformSpend'

export function paidFiltersFrom(ctx: QueryContext): PaidFilters {
  const p = ctx.filters.platform
  return { platform: (PAID_PLATFORMS as readonly string[]).includes(p ?? '') ? (p as PaidPlatform) : null }
}

/**
 * Paid Media (spec cap. 15). Poarta paginii e `paid.summary`: fără import, starea „fără sursă” (decizia AG) cu acțiunea
 * „Importă CSV"; cu import, KPI, buget și pacing, evoluție și tabelul pe zi/platformă/cont/campanie.
 */
export function PaidPage() {
  const { brand, ctx, user, changeFilters } = useLayout()
  if (!brand || !ctx) return null
  // Bugetul îl scrie echipa agenției (RLS verifică rolul și accesul la brand); clientul doar îl vede.
  return <PaidContent brand={brand} ctx={ctx} canImport={user.role === 'agency_admin'} canEditBudget={user.role !== 'client_viewer'} onPeriod={(period) => changeFilters({ period })} />
}

function PaidContent({ brand, ctx, canImport, canEditBudget, onPeriod }: { brand: Brand; ctx: QueryContext; canImport: boolean; canEditBudget: boolean; onPeriod: (period: ReturnType<typeof periodEndingAt>) => void }) {
  const providers = useProviders()
  const f = paidFiltersFrom(ctx)
  const key = ctxKey(ctx)
  const summary = useAsync(() => providers.paid.summary(ctx, f), [providers, key])
  // Planul în vigoare la sfârșitul perioadei alese: se schimbă odată cu perioada, nu cu filtrul de platformă.
  const budget = useAsync(() => providers.paid.budget(ctx), [providers, brand.id, ctx.period.to])
  const series = useAsync(() => providers.paid.series(ctx, f), [providers, key])
  const rows = useAsync(() => providers.paid.rows(ctx, f), [providers, key])
  const breakdown = useAsync(() => providers.paid.breakdown(ctx, f), [providers, key])

  if (summary.state.status === 'loading') return <div role="status" aria-label="Se încarcă Paid media" className="h-64 rounded-xl bg-skeleton" />
  if (summary.state.status === 'failed') return <ProviderProblem result={{ kind: 'error', message: summary.state.message }} onRetry={summary.reload} />
  const result = summary.state.value
  if (result.kind === 'not_connected') return <ImportGate label="Paid media" text={BRAND_MODULES.paid?.disconnected?.(brand.name) ?? result.reason} canImport={canImport} />
  if (result.kind === 'error') return <ProviderProblem result={result} onRetry={summary.reload} />
  const s = result.data

  return (
    <div className="flex flex-col gap-5">
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-border bg-surface px-4 py-3 text-[12.5px] text-text-2 shadow-1">
        <span>Date până la <span className="font-mono text-[12px] text-text">{formatDate(s.data_as_of)}</span></span>
        <span>Importat la <span className="font-mono text-[12px] text-text">{formatDateTime(s.imported_at)}</span></span>
        <span>Monedă <strong className="font-semibold text-text">{s.currency}</strong></span>
        <span>Fus orar al exportului <strong className="font-semibold text-text">{s.source_timezone}</strong></span>
      </p>
      {/^\d{4}-\d{2}-\d{2}$/.test(s.data_as_of) && s.data_as_of < ctx.period.from && (
        <NoDataInPeriod lastDay={s.data_as_of} ctx={ctx} onShow={() => onPeriod(periodEndingAt(s.data_as_of, ctx.period))} />
      )}
      <PaidKpis kpis={s.kpis} ctx={ctx} />
      <div className="az-grid az-pair">
        <BudgetSection
          className="az-s7"
          state={budget.state}
          onRetry={budget.reload}
          editing={
            canEditBudget
              ? {
                  defaultPeriod: { from: ctx.period.from, to: ctx.period.to },
                  defaultCurrency: /^[A-Z]{3}$/.test(s.currency) ? s.currency : 'RON',
                  onSave: async (b) => {
                    const r = await providers.paid.saveBudget(brand, b)
                    if (r.kind === 'ready') budget.reload()
                    return r.kind === 'ready' ? null : r.kind === 'error' ? r.message : r.reason
                  },
                  onDelete: async (id) => {
                    const r = await providers.paid.deleteBudget(id)
                    if (r.kind === 'ready') budget.reload()
                    return r.kind === 'ready' ? null : r.kind === 'error' ? r.message : r.reason
                  },
                }
              : undefined
          }
        />
        <PlatformSpend state={breakdown.state} onRetry={breakdown.reload} className="az-s5" />
      </div>
      <Section id="evolution" title="Evoluție" description={`Cost (${s.currency}) și rezultate, în grafice separate. Zilele neimportate apar ca gol, nu ca zero.`}>
        <Resolved state={series.state} onRetry={series.reload} loadingLabel="Se încarcă evoluția" skeletonClass="h-60">
          {(d) => {
            const labels = d.spend.map((p) => formatDayMonth(p.date))
            const dates = d.spend.map((p) => p.date)
            return (
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <TrendChart title={`Cost (${d.currency})`} labels={labels} dates={dates} series={[{ key: 'spend', name: `Cost (${d.currency})`, color: 'var(--accent)', values: d.spend.map((p) => p.value) }]} format="int" height={200} />
                <TrendChart title={d.results_label} labels={labels} dates={dates} series={[{ key: 'results', name: d.results_label, color: 'var(--lav)', values: d.results.map((p) => p.value) }]} format="int" height={200} />
              </div>
            )
          }}
        </Resolved>
      </Section>
      <CampaignsTable state={breakdown.state} onRetry={breakdown.reload} />
      <PaidTable state={rows.state} currency={s.currency} onRetry={rows.reload} />
    </div>
  )
}

/**
 * Sursa e conectată, dar ultima zi cu date e înaintea perioadei alese (de ex. sincronizarea s-a oprit): spunem asta
 * explicit și oferim perioada de aceeași lungime care se termină în ultima zi înregistrată. Nu ascunde KPI-urile.
 */
function NoDataInPeriod({ lastDay, ctx, onShow }: { lastDay: string; ctx: QueryContext; onShow: () => void }) {
  const target = periodEndingAt(lastDay, ctx.period)
  return (
    <section aria-label="Fără date în perioada aleasă">
      <EmptyState
        title="Nu avem date Paid media în perioada aleasă"
        text={`Pentru ${formatRange(ctx.period.from, ctx.period.to)} nu există nicio zi importată. Ultima zi înregistrată este ${formatDate(lastDay)}: colectarea nu a adus date mai noi.`}
        action={{ label: `Vezi ultimele date înregistrate (${formatRange(target.from, target.to)})`, onClick: onShow }}
      />
    </section>
  )
}
